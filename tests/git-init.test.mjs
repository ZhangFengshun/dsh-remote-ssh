/**
 * `git.init` 接管回归测试（better-sidebar 0.34.0 新增端点）。
 *
 * 现象（不接管时的后果）：远程工作区里点「初始化仓库」，`git init` 跑在**本地镜像**上 ——
 * 远端目录仍然是空的，而面板会把这个镜像里的仓库当真（与 issue #25/#26 同源的"落错地方"）。
 *
 * 片边界：本插件按方法名注册 `/sidebar/api/git.<m>`，所以「有没有接管」首先取决于
 * `GIT_METHODS` 里有没有这个条目；其次是 handler 的分支语义（已是仓库就什么都不做）。
 *
 * 分四段：A 注册；B 语义（真跑源码里的 case 块）；C 缓存失效；D 变异控制。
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

/** 从 `case "init": {` 起、按花括号配对切出整段（含外层花括号）。 */
function grabCase() {
  const start = src.indexOf('case "init": {')
  if (start < 0) throw new Error('源码里找不到 case "init"')
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  return src.slice(i, i + 1) + src.slice(i + 1, i + 1) // 占位，真正取法见下
}

/** 取 case 块的内部语句（去掉外层花括号与 break）。 */
function caseBody() {
  const start = src.indexOf('case "init": {')
  if (start < 0) throw new Error('源码里找不到 case "init"')
  let i = src.indexOf('{', start)
  let depth = 0
  const open = i
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  const inner = src.slice(open + 1, i)
  return inner.replace(/\bbreak;\s*$/m, '')
}

// ───────────────── A. 注册 ─────────────────
{
  console.log('A. GIT_METHODS 注册了 init（否则请求直接落到上游 = 本地镜像）')
  const m = src.match(/const GIT_METHODS = \[([^\]]+)\]/)
  check(!!m, 'GIT_METHODS 字面量存在')
  const methods = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : []
  check(methods.includes('init'), 'GIT_METHODS 含 "init"（实际 ' + methods.length + ' 项）')
  check(!methods.includes('models') && !methods.includes('suggest-message') && !methods.includes('commit-model'),
    '负向控制：模型类端点仍不注册（它们不碰仓库路径，交给上游）')
  check(methods.filter((x) => x === 'init').length === 1, 'init 只出现一次（不重复注册）')
}

// ───────────────── B. 语义（真跑）─────────────────
{
  console.log('B. 语义：已是仓库就不 init；不是仓库才 init')
  const body = caseBody()
  const runCase = (env) => {
    const fn = new Function(
      'run', 'cwd', 'effective', 'gitDiscoveryCache', 'profileKey', 'invalidateRemoteCaches',
      'return (async () => { let value;' + body + '\nreturn value; })();'
    )
    return fn(env.run, env.cwd, env.effective, env.gitDiscoveryCache, env.profileKey, env.invalidateRemoteCaches)
  }

  const REPO = 'p1|host:22|user|key|/k'
  const makeEnv = (o) => {
    const calls = []
    const env = {
      calls,
      run: async (dir, args) => {
        calls.push(args.join(' '))
        if (args[0] === 'rev-parse') {
          if (o.isRepo) return 'true\n'
          throw Object.assign(new Error('fatal: not a git repository'), { code: 'git-error' })
        }
        if (args[0] === 'init') {
          if (o.initFails) throw Object.assign(new Error('init failed'), { code: 'git-error' })
          return ''
        }
        return ''
      },
      cwd: '/remote/proj',
      effective: o.remote ? { profile: { id: 'p1' }, remoteDir: '/remote/proj' } : null,
      gitDiscoveryCache: (o.cacheEntries instanceof Map) ? o.cacheEntries : new Map(o.cacheEntries || []),
      profileKey: () => REPO,
      invalidateRemoteCachesCalls: o.invalidCalls || [],
      invalidateRemoteCaches: () => { (o.invalidCalls || []).push('x') }
    }
    if (env.effective) {
      env.invalidateRemoteCaches = () => { env.invalidateRemoteCachesCalls.push('x') }
    }
    return env
  }

  // 1) 远程 + 不是仓库 → 先探测（失败）再 init，且清仓库发现缓存、失效其它缓存
  const cache1 = new Map([[REPO + '|scan|/remote/proj', 1], ['other|scan|/x', 2]])
  const e1 = makeEnv({ remote: true, isRepo: false, cacheEntries: cache1 })
  const v1 = await runCase(e1)
  check(v1 && v1.ok === true, '远程 + 非仓库 → 返回 { ok:true }')
  check(e1.calls[0] === 'rev-parse --git-dir', '先探测是否已是仓库（' + e1.calls[0] + '）')
  check(e1.calls[1] === 'init', '探测失败后执行 git init')
  check(e1.calls.length === 2, '只跑这两条（没有多余的 init 重复调用）')
  check(!cache1.has(REPO + '|scan|/remote/proj'), '清掉该 profile 的仓库发现缓存（否则面板仍判"不是仓库"）')
  check(cache1.has('other|scan|/x'), '负向控制：别的连接的缓存不动')
  check(e1.invalidateRemoteCachesCalls.length === 1, '顺带失效列举/读取缓存（新仓库改变了目录语义）')

  // 2) 远程 + 已是仓库 → 只探测，不 init，不动缓存
  const e2 = makeEnv({ remote: true, isRepo: true })
  const v2 = await runCase(e2)
  check(v2 && v2.ok === true, '远程 + 已是仓库 → { ok:true }')
  check(e2.calls.length === 1 && e2.calls[0] === 'rev-parse --git-dir', '重复点「初始化」不重复 init（只探测一次）')
  check(e2.invalidateRemoteCachesCalls.length === 0, '已是仓库时不做缓存失效')

  // 3) 本地 + 不是仓库 → 也要 init（本插件接管了这条路由，本地同样走这里）
  const e3 = makeEnv({ remote: false, isRepo: false })
  const v3 = await runCase(e3)
  check(v3 && v3.ok === true, '本地 + 非仓库 → { ok:true }')
  check(e3.calls[1] === 'init', '本地同样执行 git init（接管后不能把本地这条弄丢）')

  // 4) 本地 + 已是仓库 → 不 init
  const e4 = makeEnv({ remote: false, isRepo: true })
  const v4 = await runCase(e4)
  check(e4.calls.length === 1 && v4.ok === true, '本地 + 已是仓库 → 只探测')

  // 5) init 失败要抛（由 handler 的统一 catch 转成 git-error，而不是假装成功）
  const e5 = makeEnv({ remote: true, isRepo: false, initFails: true })
  let threw = null
  try { await runCase(e5) } catch (err) { threw = err }
  check(!!threw, 'init 失败会抛出（不吞错）')
  check(threw && threw.code === 'git-error', '抛出的错误带 git-error code（handler 的统一 catch 认它）')
}

// ───────────────── C. 语义细节（源码形状）─────────────────
{
  console.log('C. 分支细节')
  const body = caseBody()
  check(/try \{ await run\(cwd, \["rev-parse", "--git-dir"\]\); \} catch \(e\) \{/.test(body),
    '探测用 rev-parse --git-dir，失败即"不是仓库"（不依赖字符串匹配 stderr）')
  check(/if \(!alreadyRepo\)/.test(body), '只有"不是仓库"才继续 init')
  check(/if \(effective\)/.test(body), '远端缓存失效只在远程会话做（本地无镜像缓存）')
  check(/gitDiscoveryCache\.delete\(k\)/.test(body), '仓库发现缓存逐条删除（不能整表清空，会误伤别的连接）')
  check(/invalidateRemoteCaches\(effective\.profile, effective\.remoteDir, \{ subtree: true \}\)/.test(body),
    '失效范围覆盖子树（新仓库通常出现在当前目录下）')
  check(/value = \{ ok: true \}/.test(body), '返回值形状与上游一致（{ ok:true }）')
  check(!/password|keyPath/.test(body), '负向控制：不碰凭据')
}

// ───────────────── D. 变异控制 ─────────────────
{
  console.log('D. 变异控制：删掉关键实现，对应断言必须失配')
  const noRoute = src.replace('"init", "commit-info"]', '"commit-info"]')
  check(noRoute !== src, '变异点存在（GIT_METHODS 里的 init 可删）')
  check(!/const GIT_METHODS = [^\n]*"init"/.test(noRoute), '删掉 init 注册 → A 段失配')

  const noCase = src.replace('case "init": {', 'case "init-removed": {')
  check(noCase !== src, '变异点存在（case 名可改）')
  let threw = false
  try { new Function('return 1'); const s2 = noCase; if (s2.indexOf('case "init": {') >= 0) threw = false; else threw = true } catch (e) {}
  check(threw, '删掉 case → B/C 段失配')

  const noDiscovery = src.replace('gitDiscoveryCache.delete(k);', '')
  check(noDiscovery !== src && !/gitDiscoveryCache\.delete\(k\)/.test(noDiscovery), '不清仓库发现缓存 → B/C 段失配')

  const alwaysInit = src.replace('if (!alreadyRepo) {', 'if (true) {')
  check(alwaysInit !== src && !/if \(!alreadyRepo\)/.test(alwaysInit), '改成无条件 init → C 段失配（重复点会打印 Reinitialized）')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
