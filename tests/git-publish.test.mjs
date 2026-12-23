/**
 * `git.publish` 接管回归测试（better-sidebar 0.36.0 新增端点）—— 本插件 2.4.59。
 *
 * 上游语义（lib/index.js 的 publish$1）：
 *   root = repoRoot(cwd, selected) → `git remote` 取名字列表 → origin 优先、否则第一个 →
 *   没有远端抛 GitCommandError("no remote configured", "git-error") →
 *   `git push --set-upstream <remote> HEAD` → 返回 { ok:true }。
 * 不接管的话，远程工作区里点「发布分支」会在**本地镜像**上跑 git push（镜像与远端无关）。
 *
 * 分四段：A 注册；B 语义（真跑源码里的 case 块）；C 真实处理器（假 SSH，确认跑在远端仓库）；D 变异控制。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(join(root, 'lib', 'index.js'), 'utf8')

let pass = 0
let fail = 0
const check = (cond, label) => {
  if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) }
}

function grab(text, name) {
  const start = text.indexOf(name)
  if (start < 0) throw new Error(name + ' not found')
  const declStart = text.lastIndexOf('\n', start)
  let i = text.indexOf('{', start)
  let depth = 0
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') { depth--; if (depth === 0) break }
  }
  return text.slice(declStart + 1, i + 1)
}

/** 取 case 块的内部语句（去掉外层花括号与 break）。 */
function publishCaseBody(source) {
  const start = source.indexOf('case "publish": {')
  if (start < 0) throw new Error('源码里找不到 case "publish"')
  const open = source.indexOf('{', start)
  let i = open
  let depth = 0
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}') { depth--; if (depth === 0) break }
  }
  return source.slice(open + 1, i).replace(/\bbreak;\s*$/m, '')
}

const PATH_HELPERS = [
  grab(src, 'function isAbsoluteLocalPath'),
  grab(src, 'function resolveSessionPath'),
  grab(src, 'function unresolvedPathMessage'),
  grab(src, 'function classifyRequestPathSyntax'),
  grab(src, 'function looksLikeRemoteAbsolutePath')
].join('\n')

const writeJson = (res, status, obj) => { res.status = status; res.body = obj }
const writeOk = (res, value) => { res.status = 200; res.body = { ok: true, value: value } }
const readJsonBody = async (req) => req.__body
const requestTrust = () => 'ok'
const denyRequest = (res, why) => { res.status = 403; res.body = { ok: false, error: { code: 'denied', message: why } } }
const makeRes = () => ({ status: 0, body: undefined, writeHead(s) { this.status = s; return this }, end() { return this }, setHeader() { return this } })
const SESSION_DIR = '/mirror/ws-alpha'
const REMOTE_ROOT = '/remote/proj'
const makeCtx = () => ({ get: (n) => (n === 'sessions' ? { get: (id) => (id === 'sess-1' ? { header: { cwd: SESSION_DIR } } : null) } : null), logger: { debug() {}, warn() {}, error() {} } })

// ───────────────── A. 注册 ─────────────────
{
  console.log('A. GIT_METHODS 注册了 publish')
  const m = src.match(/const GIT_METHODS = \[([^\]]+)\]/)
  check(!!m, 'GIT_METHODS 字面量存在')
  const methods = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : []
  check(methods.includes('publish'), 'GIT_METHODS 含 "publish"（实际 ' + methods.length + ' 项）')
  check(methods.filter((x) => x === 'publish').length === 1, 'publish 只出现一次（不重复注册）')
  check(!methods.includes('models') && !methods.includes('suggest-message') && !methods.includes('commit-model'),
    '负向控制：模型类端点仍不注册')
}

// ───────────────── B. 语义（真跑 case 块）─────────────────
console.log('\nB. 语义：origin 优先 / 首个远端 / 无远端报错 / 不改缓存')
function runPublish(env) {
  const body = publishCaseBody(src)
  const fn = new Function('run', 'cwd', 'return (async () => { let value;' + body + '\nreturn value; })();')
  return fn(env.run, env.cwd)
}
function envWith(remoteOut, opts) {
  const o = opts || {}
  const calls = []
  const env = {
    calls,
    cwd: '/remote/proj',
    run: async (dir, args) => {
      calls.push(args.join(' '))
      if (dir !== env.cwd) throw new Error('run 用了错误的目录: ' + dir)
      if (args[0] === 'remote') {
        if (o.remoteFails) throw { code: 'git-error', message: 'remote failed' }
        return remoteOut
      }
      if (args[0] === 'push' && o.pushFails) throw { code: 'git-error', message: 'rejected (non-fast-forward)' }
      return ''
    }
  }
  return env
}
{
  const e = envWith('origin\n')
  const v = await runPublish(e)
  check(v && v.ok === true, 'B1 只有 origin → 返回 { ok:true }')
  check(e.calls.length === 2 && e.calls[0] === 'remote', 'B2 先跑 git remote 列远端')
  check(e.calls[1] === 'push --set-upstream origin HEAD', 'B3 再跑 push --set-upstream origin HEAD（与上游同形）')
}
{
  const e = envWith('fork\norigin\nupstream\n')
  await runPublish(e)
  check(e.calls[1] === 'push --set-upstream origin HEAD', 'B4 origin 不在第一个时仍优先 origin（与上游同）')
}
{
  const e = envWith('upstream\nfork\n')
  await runPublish(e)
  check(e.calls[1] === 'push --set-upstream upstream HEAD', 'B5 没有 origin → 取列出的第一个远端')
}
{
  const e = envWith('\n   \n')
  let threw = null
  try { await runPublish(e) } catch (err) { threw = err }
  check(!!threw, 'B6 没有任何远端 → 抛错（不假装成功）')
  check(threw && threw.code === 'git-error', 'B7 错误码是 git-error（handler 统一 catch 认它）')
  check(threw && threw.message === 'no remote configured', 'B8 错误文案与上游一致（no remote configured）')
  check(e.calls.length === 1 && e.calls[0] === 'remote', 'B9 无远端时不执行 push')
}
{
  const e = envWith('origin\n', { remoteFails: true })
  let threw = null
  try { await runPublish(e) } catch (err) { threw = err }
  check(!!threw && threw.code === 'git-error', 'B10 git remote 失败 → 原样抛出（不吞错）')
}
{
  const e = envWith('origin\n', { pushFails: true })
  let threw = null
  try { await runPublish(e) } catch (err) { threw = err }
  check(!!threw && threw.code === 'git-error', 'B11 push 被拒（如 non-fast-forward）→ 原样抛出')
}
{
  const body = publishCaseBody(src)
  check(!/invalidateRemoteCaches|freshnessForgetProfile|gitStatusCache|gitDiscoveryCache/.test(body), 'B12 push 不改工作树 → 不触碰任何缓存（与 git.push 同）')
  check(!/payload/.test(body), 'B13 refspec 固定为 HEAD、restrict 名称只取自 git remote 输出（不接受调用方给的 branch，防被当成 push 选项）')
  check(/"--set-upstream", remoteName, "HEAD"/.test(body), 'B14 参数顺序：push --set-upstream <remote> HEAD')
}

// ───────────────── C. 真实处理器（假 SSH）─────────────────
console.log('\nC. 真实处理器：远程会话的 publish 跑在远端仓库')
function gitSandbox(opts) {
  const rec = { calls: [], invalidations: [], freshness: [] }
  const responses = opts.responses || {}
  const key = (dir, args) => dir + ' :: ' + args.join(' ')
  const handler = new Function(
    'join', 'existsSync', 'readFileSync', 'ctx', 'requestTrust', 'denyRequest', 'writeJson', 'writeOk', 'readJsonBody',
    'matchRemoteWorkspace', 'readRemoteInfoSync', 'getProfile', 'localToRemote', 'runGitLocal', 'runGitRemote',
    'invalidateRemoteCaches', 'freshnessForgetProfile', 'wrapperDir',
    PATH_HELPERS + '\n' +
    grab(src, 'function shellQuote') + '\n' +
    grab(src, 'function shellQuotePath') + '\n' +
    grab(src, 'function sessionCwdFrom') + '\n' +
    grab(src, 'function gitContextOf') + '\n' +
    grab(src, 'function selectedRemoteDirOf') + '\n' +
    grab(src, 'function normalizeCachePath') + '\n' +
    grab(src, 'async function interceptGitHandler') + '\n' +
    'return interceptGitHandler;'
  )(
    join, () => false, () => '', makeCtx(), requestTrust, denyRequest, writeJson, writeOk, readJsonBody,
    (a, b) => ({ mirrorPath: SESSION_DIR }),
    (p) => (typeof p === 'string' && p.indexOf(SESSION_DIR) === 0
      ? { profileId: 'p1', host: '<host>', user: '<user>', keyPath: '<key>', remotePath: REMOTE_ROOT, mirrorPath: SESSION_DIR } : null),
    () => ({ id: 'p1' }),
    (local, mirror, remoteRoot) => String(remoteRoot) + String(local).replace(/\\/g, '/').slice(String(mirror).replace(/\\/g, '/').length),
    async (dir, args) => {
      rec.calls.push(['local', dir, args.join(' ')])
      const v = responses[key(dir, args)]
      if (v instanceof Error) throw v
      return v === undefined ? '' : v
    },
    async (profile, dir, args) => {
      rec.calls.push(['remote', dir, args.join(' ')])
      const v = responses[key(dir, args)]
      if (v instanceof Error) throw v
      return v === undefined ? '' : v
    },
    (p, path, o) => { rec.invalidations.push([path, o]) },
    (stateDir, profileId) => { rec.freshness.push([stateDir, profileId]) },
    '/wrapper'
  )
  return { handler, rec }
}
async function call(handler, payload) {
  const res = makeRes()
  await handler({ method: 'POST', headers: {}, __body: payload }, res, 'publish')
  return res
}
{
  const { handler, rec } = gitSandbox({
    responses: {
      [REMOTE_ROOT + ' :: remote']: 'origin\n',
      [REMOTE_ROOT + ' :: push --set-upstream origin HEAD']: 'ok\n'
    }
  })
  const r = await call(handler, { sessionId: 'sess-1' })
  check(r.status === 200 && r.body.ok === true && r.body.value && r.body.value.ok === true, 'C1 远程会话 publish → 200 { ok:true }')
  check(rec.calls.length === 2 && rec.calls.every((c) => c[0] === 'remote'), 'C2 两条 git 命令都走 runGitRemote（不在本机跑）')
  check(rec.calls[0][1] === REMOTE_ROOT && rec.calls[0][2] === 'remote', 'C3 git remote 跑在远端工作区根')
  check(rec.calls[1][1] === REMOTE_ROOT && rec.calls[1][2] === 'push --set-upstream origin HEAD', 'C4 push 跑在远端工作区根、参数与上游一致')
  check(rec.calls.every((c) => !String(c[1]).startsWith(SESSION_DIR)), 'C5 没有任何调用落到本地镜像目录')
  check(rec.invalidations.length === 0 && rec.freshness.length === 0, 'C6 publish 不改工作树 → 无缓存失效')
}
{
  const selected = SESSION_DIR + '/sub-a'
  const remoteSelected = REMOTE_ROOT + '/sub-a'
  const { handler, rec } = gitSandbox({
    responses: {
      [remoteSelected + ' :: remote']: 'origin\n',
      [remoteSelected + ' :: push --set-upstream origin HEAD']: 'ok\n'
    }
  })
  const r = await call(handler, { sessionId: 'sess-1', repoRoot: selected })
  check(r.status === 200 && r.body.value.ok === true, 'C7 带 repoRoot（选中子仓库）→ 200')
  check(rec.calls.length === 2 && rec.calls.every((c) => c[1] === remoteSelected), 'C8 带 repoRoot 时在该子仓库上跑（与上游 selectedRepo 一致）')
}
{
  const { handler, rec } = gitSandbox({ responses: { [REMOTE_ROOT + ' :: remote']: '  \n' } })
  const r = await call(handler, { sessionId: 'sess-1' })
  check(r.status === 500 && r.body.error && r.body.error.code === 'git-error' && r.body.error.message === 'no remote configured',
    'C9 远端没有配置远端 → 500 git-error「no remote configured」')
  check(rec.calls.length === 1, 'C10 无远端时只探测一次，不发 push')
}

// ───────────────── D. 变异控制 ─────────────────
console.log('\nD. 变异控制：改坏关键逻辑，对应断言必须失配')
{
  const noRoute = src.replace('"history", "repositories", "publish", "init"', '"history", "repositories", "init"')
  check(noRoute !== src && !/const GIT_METHODS = [^\n]*"publish"/.test(noRoute), 'D1 删掉 publish 注册 → A 段失配')

  const noCase = src.replace('case "publish": {', 'case "publish-removed": {')
  check(noCase !== src && noCase.indexOf('case "publish": {') < 0, 'D2 删掉 case → B/C 段失配')

  // 变异 1：不再优先 origin，改成永远取第一个
  const noOrigin = src.replace('listed.indexOf("origin") >= 0 ? "origin" : listed[0]', 'listed[0]')
  check(noOrigin !== src, 'D3 变异点存在（origin 优先可删）')
  const fnNoOrigin = new Function('run', 'cwd', 'return (async () => { let value;' + publishCaseBody(noOrigin) + '\nreturn value; })();')
  const calls = []
  await fnNoOrigin(async (dir, args) => { calls.push(args.join(' ')); return args[0] === 'remote' ? 'fork\norigin\n' : '' }, '/r')
  check(calls[1] === 'push --set-upstream fork HEAD', 'D4 变异版对 fork/origin 选了 fork（说明 B4 断言有牙）')

  // 变异 2：去掉「无远端」守卫 → 会对 undefined 执行 push
  const noGuard = src.replace('if (remoteName === undefined) throw { code: "git-error", message: "no remote configured" };', '')
  check(noGuard !== src && !/if \(remoteName === undefined\) throw/.test(publishCaseBody(noGuard)), 'D5 变异点存在（无远端守卫可删）')
  const fnNoGuard = new Function('run', 'cwd', 'return (async () => { let value;' + publishCaseBody(noGuard) + '\nreturn value; })();')
  const calls2 = []
  const v2 = await fnNoGuard(async (dir, args) => { calls2.push(args.join(' ')); return args[0] === 'remote' ? '' : '' }, '/r')
  check(calls2.length === 2 && calls2[1] === ['push', '--set-upstream', undefined, 'HEAD'].join(' ') && v2 && v2.ok === true,
    'D6 变异版无远端也会执行 push 并假装成功（说明 B6-B9 断言有牙）')

  // 变异 3：丢掉 HEAD refspec → push 命令形状不对
  const noHead = src.replace('["push", "--set-upstream", remoteName, "HEAD"]', '["push", "--set-upstream", remoteName]')
  check(noHead !== src, 'D7 变异点存在（push 参数里的 HEAD 可删）')
  const fnNoHead = new Function('run', 'cwd', 'return (async () => { let value;' + publishCaseBody(noHead) + '\nreturn value; })();')
  const calls3 = []
  await fnNoHead(async (dir, args) => { calls3.push(args.join(' ')); return args[0] === 'remote' ? 'origin\n' : '' }, '/r')
  check(calls3[1] === 'push --set-upstream origin', 'D8 变异版丢掉 HEAD refspec（说明 B3/B14 断言有牙）')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
