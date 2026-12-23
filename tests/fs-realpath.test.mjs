// better-sidebar 0.36.0 新增端点 `fs.realpath` 接管测试 —— 本插件 2.4.59。
//
// 客户端用途（上游 client.js）：open-with / reveal 前把路径交给宿主做 realpath 规范化
// （symlink/junction 归一）；"失败回落输入"是契约的一部分（A failed canonicalization degrades
// to the input）。未接管时上游会在本机对本地镜像路径跑 realpath —— 远程工作区里客户端提交的
// 就是本地镜像路径，所以本插件两个分支都按「按会话 cwd 归一 → 本机镜像 realpath → 失败回落」
// 实现，且绝不回退 process.cwd()、不产生 SSH 命令。
//
// 分四段：A 辅助函数真文件系统；B 真实处理器（本地/远程会话）；C 接线；D 变异负向控制。
import { readFileSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs'
import { stat, open, readFile, writeFile, rename, rm, mkdir, opendir, lstat, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(root + '/lib/index.js', 'utf8')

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

let pass = 0, fail = 0
const check = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) } }

const REALPATH_HELPER = grab(src, 'async function realpathOrInput')

const base = mkdtempSync(join(tmpdir(), 'dsh-0360-fs-'))
const MIRROR_BASE = join(base, 'remote-workspaces')
const WS_ROOT = join(MIRROR_BASE, 'ws-alpha')
const WS_SUB = join(WS_ROOT, 'sub', 'deep')
const LOCAL_DIR = join(base, 'local-real')
const REMOTE_ROOT = '/mnt/disk/data/<user>/work'
mkdirSync(WS_SUB, { recursive: true })
mkdirSync(LOCAL_DIR, { recursive: true })
mkdirSync(join(LOCAL_DIR, 'sub'), { recursive: true })
writeFileSync(join(WS_ROOT, '.remote-ssh.json'), JSON.stringify({
  profileId: 'p1', host: '<host>', port: 2222, user: '<user>', keyPath: '<key>', remotePath: REMOTE_ROOT
}))
writeFileSync(join(WS_SUB, 'existing.txt'), 'MIRROR-COPY')
writeFileSync(join(LOCAL_DIR, 'plain.txt'), 'LOCAL-CONTENT')

const canon = (p) => {
  try { return realpathSync.native(p) } catch (e) { return realpathSync(p) }
}

try {
  // ---------------------------------------------------------------------------
  console.log('\nA. realpathOrInput（真实文件系统上的真实现）')
  // ---------------------------------------------------------------------------
  const realpathOrInput = new Function('realpath', REALPATH_HELPER + '\nreturn realpathOrInput;')(realpath)
  {
    const plain = join(LOCAL_DIR, 'plain.txt')
    const withDots = join(LOCAL_DIR, 'sub', '..', 'plain.txt')
    const got = await realpathOrInput(withDots)
    check(got === canon(plain), 'A1 存在的路径 → 规范化（.. 被折叠，与真实 realpath 一致）')
    check(got !== withDots, 'A2 返回值确实变了（不是把输入原样吐回）')
    const missing = join(LOCAL_DIR, 'no-such-file.txt')
    check(await realpathOrInput(missing) === missing, 'A3 不存在的路径 → 回落成输入本身（上游契约）')
    const dirGot = await realpathOrInput(join(LOCAL_DIR, 'sub'))
    check(dirGot === canon(join(LOCAL_DIR, 'sub')), 'A4 目录同样可规范化')
  }

  // ---------------------------------------------------------------------------
  // B. 真实处理器（fs 处理器切片 + 真实本机 fs）
  // ---------------------------------------------------------------------------
  console.log('\nB. 真实处理器：本地会话与远程会话')
  const writeJson = (res, status, obj) => { res.status = status; res.body = obj }
  const writeOk = (res, value) => { res.status = 200; res.body = { ok: true, value: value } }
  const readJsonBody = async (req) => req.__body
  const requestTrust = () => 'ok'
  const denyRequest = (res, why) => { res.status = 403; res.body = { ok: false, error: { code: 'denied', message: why } } }
  const makeRes = () => ({ status: 0, body: undefined, writeHead(s) { this.status = s; return this }, end() { return this }, setHeader() { return this } })
  const call = async (handler, payload, method) => {
    const res = makeRes()
    await handler({ method: 'POST', headers: {}, __body: payload }, res, method)
    return res
  }

  function sandboxReal(opts) {
    const rec = { cmds: [], remotePaths: [] }
    const workspaces = opts.workspaces || []
    const sandboxSrc = [
      grab(src, 'function isAbsoluteLocalPath'),
      grab(src, 'function resolveSessionPath'),
      grab(src, 'function unresolvedPathMessage'),
      grab(src, 'function classifyRequestPathSyntax'),
      grab(src, 'function looksLikeRemoteAbsolutePath'),
      grab(src, 'function readRemoteInfoSync'),
      grab(src, 'function matchRemoteWorkspace'),
      grab(src, 'function remoteWorkspaceForPath'),
      'let dshHomeFromContext = "";',
      grab(src, 'function dshHomeDir'),
      grab(src, 'function legacyMirrorBaseDirs'),
      grab(src, 'function isUnderMirrorBase'),
      grab(src, 'function localToRemote'),
      grab(src, 'function readPathsField'),
      grab(src, 'function sidebarEntriesFrom'),
      grab(src, 'function toPosixRelative'),
      grab(src, 'function fsSearchResult'),
      grab(src, 'function sessionCwdFrom'),
      grab(src, 'async function localReadText'),
      grab(src, 'async function localWriteFile'),
      grab(src, 'async function localListDir'),
      grab(src, 'async function localRenameEntry'),
      grab(src, 'async function localRemoveEntry'),
      grab(src, 'async function localMakeDir'),
      grab(src, 'async function localCreateFile'),
      REALPATH_HELPER,
      grab(src, 'async function interceptFsHandler'),
    ].join('\n')
    const maybePatched = opts.patchSrc ? opts.patchSrc(sandboxSrc) : sandboxSrc
    const built = new Function(
      'join', 'dirname', 'basename', 'stat', 'open', 'readFile', 'writeFile', 'rename', 'rm', 'mkdir',
      'opendir', 'lstat', 'existsSync', 'readFileSync', 'homedir', 'READ_LIMIT', 'LIST_LIMIT', 'process', 'realpath',
      'ctx', 'requestTrust', 'denyRequest', 'writeJson', 'writeOk', 'readJsonBody',
      'getProfile', 'shellQuotePath', 'runPooled', 'invalidateRemoteCaches',
      'settingsFace', 'mirrorBaseDir',
      'remoteReadForSidebar', 'remoteListForSidebar', 'remoteWriteFile',
      maybePatched + '\nreturn interceptFsHandler;'
    )(
      join, dirname, basename, stat, open, readFile, writeFile, rename, rm, mkdir,
      opendir, lstat, (s) => { try { readFileSync(s); return true } catch (e) { return false } }, readFileSync, () => base, 524288, 1000, process, realpath,
      { get: () => null, logger: { debug() {}, warn() {}, error() {} } },
      requestTrust, denyRequest, writeJson, writeOk, readJsonBody,
      () => ({ id: 'p1' }), (p) => "'" + String(p) + "'",
      async (profile, cmd) => { rec.cmds.push(String(cmd)); return { ok: true, stdout: '', stderr: '' } },
      () => {},
      { read: () => ({ workspaces: workspaces }) },
      () => MIRROR_BASE,
      async (profile, rp) => { rec.remotePaths.push(rp); return { kind: 'text', content: 'REMOTE:' + rp, truncated: false } },
      async (profile, rp) => { rec.remotePaths.push(rp); return [] },
      async (runner, profile, rp) => { rec.remotePaths.push(rp); return { ok: true, exitCode: 0 } }
    )
    return { handler: built, rec }
  }
  const WS = [{ mirrorPath: WS_ROOT, title: 'ws-alpha' }]

  {
    const { handler, rec } = sandboxReal({ workspaces: WS })
    const r = await call(handler, { sessionId: 's1', cwd: LOCAL_DIR, path: 'plain.txt' }, 'fs.realpath')
    check(r.status === 200 && r.body && r.body.ok === true && r.body.value && typeof r.body.value.path === 'string', 'B1 本地会话相对路径 → 200 + { path }')
    check(r.body.value.path === canon(join(LOCAL_DIR, 'plain.txt')), 'B2 相对路径按会话 cwd 解析并 realpath 规范化（不落到 process.cwd()）')
    check(rec.cmds.length === 0 && rec.remotePaths.length === 0, 'B3 本地分支不产生 SSH')
  }
  {
    const { handler } = sandboxReal({ workspaces: WS })
    const withDots = join(LOCAL_DIR, 'sub', '..', 'plain.txt')
    const r = await call(handler, { sessionId: 's1', cwd: LOCAL_DIR, path: withDots }, 'fs.realpath')
    check(r.status === 200 && r.body.value.path === canon(join(LOCAL_DIR, 'plain.txt')) && r.body.value.path !== withDots,
      'B4 含 .. 的路径被规范化成真实路径')
  }
  {
    const { handler } = sandboxReal({ workspaces: WS })
    const missing = join(LOCAL_DIR, 'no-such-file.txt')
    const r = await call(handler, { sessionId: 's1', cwd: LOCAL_DIR, path: missing }, 'fs.realpath')
    check(r.status === 200 && r.body.value.path === missing, 'B5 不存在的路径 → 200 + 回落成解析后的请求路径（不报错）')
  }
  {
    const { handler } = sandboxReal({ workspaces: WS })
    const r = await call(handler, { sessionId: 's1', cwd: LOCAL_DIR }, 'fs.realpath')
    check(r.status === 400 && r.body.error && r.body.error.code === 'bad-request', 'B6 缺 path → 400 bad-request（上游 requireString 同口径）')
  }
  {
    // 远程会话：相对路径按会话 cwd（镜像根）解析，在本机镜像上 realpath；不发 SSH
    const { handler, rec } = sandboxReal({ workspaces: WS })
    const r = await call(handler, { sessionId: 's1', cwd: WS_ROOT, path: 'sub/deep/existing.txt' }, 'fs.realpath')
    const want = canon(join(WS_SUB, 'existing.txt'))
    check(r.status === 200 && r.body.value.path === want, 'B7 远程会话相对路径 → 镜像根下解析并规范化（' + r.body.value.path + '）')
    check(rec.cmds.length === 0 && rec.remotePaths.length === 0, 'B8 远程分支也不发 SSH（返回值交给本机桌面宿主，规范化在本机镜像上做）')
  }
  {
    const { handler, rec } = sandboxReal({ workspaces: WS })
    const rawRel = 'sub/deep/remote-only.txt'
    const r = await call(handler, { sessionId: 's1', cwd: WS_ROOT, path: rawRel }, 'fs.realpath')
    check(r.status === 200 && r.body.value.path === join(WS_ROOT, 'sub', 'deep', 'remote-only.txt'),
      'B9 镜像里没有的路径 → 回落成「会话 cwd 归一后的请求路径」（不是原样相对路径）')
    check(r.body.value.path !== rawRel, 'B10 回落值不是未解析的相对路径')
    check(rec.cmds.length === 0 && rec.remotePaths.length === 0, 'B11 回落路径同样零 SSH')
  }
  {
    const { handler } = sandboxReal({ workspaces: WS })
    const r = await call(handler, { sessionId: 's1', cwd: WS_ROOT, path: join(LOCAL_DIR, 'plain.txt') }, 'fs.realpath')
    check(r.status === 200 && r.body.value.path === canon(join(LOCAL_DIR, 'plain.txt')), 'B12 远程会话里的本机绝对路径仍按本机路径处理（issue #26 归属规则）')
  }
  {
    const { handler } = sandboxReal({ workspaces: WS })
    const r = await call(handler, { sessionId: 's1', cwd: LOCAL_DIR, path: '~/x.txt' }, 'fs.realpath')
    check(r.status === 400 && r.body.error && r.body.error.code === 'bad-request', 'B13 ~ 写法保持既有明确报错（不猜）')
  }

  // ---------------------------------------------------------------------------
  console.log('\nC. 接线')
  // ---------------------------------------------------------------------------
  {
    const m = src.match(/\["fs\.tree",[^\]]*\]\.forEach/)
    const fsRouteArray = m ? [...m[0].matchAll(/"(fs\.[a-zA-Z]+)"/g)].map((x) => x[1]) : []
    check(fsRouteArray.includes('fs.realpath'), 'C1 fs 路由数组注册了 fs.realpath（不接管会回落到上游）')
    const handlerText = grab(src, 'async function interceptFsHandler')
    check((handlerText.match(/method === "fs\.realpath"/g) || []).length === 2, 'C2 远端与本地两个分支都实现了 fs.realpath')
    const branches = handlerText.split('} else if (method === "').filter((b) => b.startsWith('fs.realpath"'))
    check(branches.length === 2 && branches.every((b) => b.includes('localPathOf(payload.path, pathBase)') && /realpathOrInput\((localPath|p)\)/.test(b)),
      'C3 两个分支都先按会话 cwd 归一（localPathOf）再 realpathOrInput（绝不把相对路径交给 fs）')
    check(branches.every((b) => !/(localWriteFile|localRemoveEntry|localRenameEntry|remoteWriteFile|localMakeDir|localCreateFile)\(/.test(b)),
      'C4 realpath 是只读端点：分支内不触碰写/删/重命名')
    check(/import \{[^}]*\brealpath\b[^}]*\} from "node:fs\/promises"/.test(src), 'C5 从 node:fs/promises 导入 realpath')
    check(/catch \(e\) \{ return path; \}/.test(REALPATH_HELPER), 'C6 失败回落输入（上游契约：canonicalization 失败降级为输入）')
  }

  // ---------------------------------------------------------------------------
  console.log('\nD. 变异负向控制')
  // ---------------------------------------------------------------------------
  {
    const noRoute = src.replace('"fs.createFile", "fs.realpath"]', '"fs.createFile"]')
    check(noRoute !== src && !/\["fs\.tree",[^\]]*"fs\.realpath"[^\]]*\]\.forEach/.test(noRoute), 'D1 删掉路由注册 → C1 失配')
    const brokenHelper = REALPATH_HELPER.replace('try { return await realpath(path); } catch (e) { return path; }', 'return path;')
    check(brokenHelper !== REALPATH_HELPER, 'D2 变异点存在（helper 归一逻辑可删）')
    const brokenFn = new Function('realpath', brokenHelper + '\nreturn realpathOrInput;')(realpath)
    const withDots = join(LOCAL_DIR, 'sub', '..', 'plain.txt')
    check(await brokenFn(withDots) === withDots, 'D3 去掉 realpath 调用后原样返回输入（说明 A1/A2 断言有牙）')
    const { handler } = sandboxReal({
      workspaces: WS,
      patchSrc: (s) => s
        .replace('result = { path: await realpathOrInput(localPath) };', 'result = { path: await realpathOrInput(String(payload.path || "")) };')
        .replace('result = { path: await realpathOrInput(p) };', 'result = { path: await realpathOrInput(String(payload.path || "")) };')
    })
    const r = await call(handler, { sessionId: 's1', cwd: LOCAL_DIR, path: 'plain.txt' }, 'fs.realpath')
    check(r.status === 200 && r.body.value.path === 'plain.txt', 'D4 变异版不再按会话 cwd 归一（相对路径原样返回；说明 B2 断言有牙）')
  }
} finally {
  try { rmSync(base, { recursive: true, force: true }) } catch (e) {}
}

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败')
process.exit(fail === 0 ? 0 : 1)
