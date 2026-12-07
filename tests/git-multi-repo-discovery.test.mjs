/**
 * 多仓库发现（issue #40）回归测试。
 *
 * 场景：远程工作区根 `<ROOT>` **不是** git 仓库，下面是平铺的多个独立仓库
 * （`<ROOT>/sub-a/.git`、`<ROOT>/sub-b/.git` …）。上游 better-sidebar 的「发现」是宿主侧
 * 行为（discoverRepoRoots），远程工作区被本插件接管后这半段不会跑 —— 于是 Git 面板
 * 空（`isRepo:false` 且没有 `repositories`），也没有仓库选择器。
 *
 * 本版复刻上游口径（BFS ≤4 层、每层 ≤200、跳过 `.` 开头与 node_modules、`.git` 为
 * 目录/文件/链接都算），并在 `git.status` 的 NOTREPO 分支补一次扫描；客户端选中的
 * `repoRoot`（本地镜像路径）经 `selectedRemoteDirOf` 映射到远端后，**所有** git.* 都在
 * 该仓库上执行。
 *
 * 分四段：A 解析/过滤；B 扫描命令形状；C 发现与选中（假 SSH）；D 变异负向控制。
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

function grab(name) {
  const start = src.indexOf(name)
  if (start < 0) throw new Error('源码里找不到: ' + name)
  const declStart = src.lastIndexOf('\n', start)
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  return src.slice(declStart + 1, i + 1)
}

const DISCOVERY_BLOCK = (() => {
  const a = src.indexOf('const GIT_DISCOVERY_MAX_DEPTH')
  const b = src.indexOf('async function gitStatusRemote')
  if (a < 0 || b < 0) throw new Error('找不到多仓库发现块')
  // 缓存表在 2.4.51 上移到了模块层（连接身份失效时 `dropProfileRuntime()` 要能清它），
  // 切片里不再包含声明 —— 沙箱补一份同名声明即可（真实代码用的是模块层那一份）。
  return 'const gitDiscoveryCache = new Map();\n' + src.slice(a, b)
})()

// ─────────────────────── A. 解析 / 过滤 ───────────────────────
function parseSandbox() {
  const code = [
    DISCOVERY_BLOCK,
    grab('function normalizeCachePath'),
    grab('function lruGet'),
    grab('function lruPut'),
    grab('function profileKey'),
    'const cacheEpochs = new Map();',
    grab('function cacheEpoch'),
    grab('function shellQuote'),
    grab('function shellQuotePath'),
    'return { parseRepoScanOutput, buildRepoScanCommand };'
  ].join('\n')
  return new Function(code)()
}

{
  console.log('A. parseRepoScanOutput（只认真实目录名）')
  const sb = parseSandbox()
  const p = sb.parseRepoScanOutput
  check(JSON.stringify(p('sub-a\nsub-b\n')) === '["sub-a","sub-b"]', 'A1 普通输出 → 两个仓库')
  check(JSON.stringify(p('NOTREPO\n')) === '[]', 'A2 NOTREPO → 空（父目录无仓库）')
  check(JSON.stringify(p('')) === '[]' && JSON.stringify(p(null)) === '[]', 'A3 空输出 → 空')
  check(JSON.stringify(p('sub-a\nsub-a\nsub-b\n')) === '["sub-a","sub-b"]', 'A4 去重')
  check(JSON.stringify(p('sub-a\n./sub-b\n')) === '["sub-a","sub-b"]', 'A5 真实输出形态（每行一个目录名）被完整接受')
  check(JSON.stringify(p('@@DSH_GS@@ NOTREPO\n')) === '[]', 'A6 状态标记混入 → 丢弃（2026-11-26 真实踩到）')
  check(JSON.stringify(p('/abs/path\n')) === '[]', 'A7 绝对路径 → 丢弃（防止把远端指向别处）')
  check(JSON.stringify(p('sub a\n')) === '[]', 'A8 含空白的行 → 丢弃')
  check(JSON.stringify(p('..\n.')) === '[]', 'A9 . / .. → 丢弃')
  check(p(Array.from({ length: 400 }, (_, i) => 'r' + i).join('\n')).length === 200, 'A10 上限 200 条')
  check(JSON.stringify(p('sub-a\r\nsub-b\r\n')) === '["sub-a","sub-b"]', 'A11 CRLF 换行也能解析')
}

// ─────────────────────── B. 扫描命令形状 ───────────────────────
{
  console.log('B. buildRepoScanCommand（一次往返、剪枝、深度 ≤4）')
  const sb = parseSandbox()
  const cmd = sb.buildRepoScanCommand('/data/work')
  check(cmd.split('\n')[0].trim() === '(' && /^cd '\/data\/work'/.test(cmd.split('\n')[1]), 'B1 整体包在子 shell 里、随后 cd 到工作区根')
  check(/cd '[^']+' 2>\/dev\/null \|\| \{ printf 'NOTREPO/.test(cmd), 'B2 cd 失败 → 直接 NOTREPO（不 500）')
  check(cmd.indexOf('[ -e ./.git ]') >= 0, 'B3 根目录本身就是仓库时也纳入')
  check(cmd.indexOf('node_modules/') >= 0 && cmd.indexOf('.*/') >= 0, 'B4 跳过 node_modules 与 . 开头目录')
  check(/dep\" -lt 3 /.test(cmd) && cmd.indexOf('dep=$((dep + 1))') >= 0, 'B5 最多 4 层（根 + 3 次下潜，与上游 DISCOVERY_MAX_DEPTH 一致）')
  check((cmd.match(/\" -gt 200 /g) || []).length >= 2, 'B6 每层上限 200（同层与下潜各一处，与上游 DISCOVERY_LIMIT 一致）')
  check(cmd.indexOf('[ -e "$d.git" ]') >= 0, 'B7 `.git` 为目录/文件/链接都算仓库（worktree 的 .git 是文件）')
  check(cmd.split('\n').length <= 40, 'B8 命令保持可控（' + cmd.split('\n').length + ' 行）')
  const quoted = sb.buildRepoScanCommand("/data/it's here")
  check(quoted.indexOf("'/data/it'\\''s here'") > 0, 'B9 路径含单引号被正确转义')
}

// ─────────────────────── C. 发现与选中（假 SSH） ───────────────────────
function discoverySandbox(scanOutput) {
  const rec = { pooled: [], discovered: 0 }
  const code = [
    'const cacheEpochs = new Map();',
    grab('function normalizeCachePath'),
    grab('function lruGet'),
    grab('function lruPut'),
    grab('function profileKey'),
    grab('function cacheEpoch'),
    grab('function shellQuote'),
    grab('function shellQuotePath'),
    DISCOVERY_BLOCK,
    'return { discoverRemoteRepoRoots };'
  ].join('\n')
  const fn = new Function('runPooled', code)
  const sb = fn(async (profile, script) => {
    rec.pooled.push(String(script))
    if (String(script).indexOf('NOTREPO') >= 0 && rec.pooled.length > 1) return { ok: true, stdout: '' }
    return { ok: true, stdout: typeof scanOutput === 'string' ? scanOutput : '' }
  })
  return { sb, rec }
}

function selectSandbox() {
  // 只装 selectedRemoteDirOf 及其依赖（localToRemote 的固定依赖手动给）
  const code = [
    grab('function shellQuote'),
    grab('function shellQuotePath'),
    grab('function normalizeCachePath'),
    grab('function selectedRemoteDirOf'),
    'return { selectedRemoteDirOf };'
  ].join('\n')
  // localToRemote 是插件里既有的映射器：这里给它一个与实现同口径的最小替身，单独验证
  // “镜像路径 → 远端路径”这一步与 repoRoot 的判空/拒绝语义（完整映射由 0260/0270 等既有测试覆盖）。
  const localToRemote = (local, mirror, remoteRoot) => {
    const l = String(local).replace(/\\/g, '/')
    const m = String(mirror).replace(/\\/g, '/')
    const r = String(remoteRoot).replace(/\/+$/, '')
    if (l === m) return r
    if (l.indexOf(m + '/') === 0) return r + '/' + l.slice(m.length + 1)
    return r + l.slice(m.length)
  }
  return new Function('localToRemote', code)(localToRemote)
}

{
  console.log('C. 发现 + 选中（假 SSH）')
  const remote = {
    profile: { id: 'p1', host: 'h', user: 'u', authMethod: 'key', keyPath: 'k' },
    remoteDir: '/data/work',
    ws: { mirrorPath: 'C:/mirror' },
    remoteInfo: { remotePath: '/data/work' }
  }

  // C1 父目录无仓库 → 空列表（且只扫一次）
  {
    const { sb, rec } = discoverySandbox('NOTREPO\n')
    const roots = await sb.discoverRemoteRepoRoots(remote)
    check(roots.length === 0, 'C1 父目录无仓库 → []（isRepo:false 由调用方给出）')
    check(rec.pooled.length === 1, 'C2 只发 1 条扫描命令（不是 N 条）')
    check(rec.pooled[0].indexOf('NOTREPO') >= 0, 'C3 扫描命令带 NOTREPO 兜底')
  }

  // C4 有子仓库 → 绝对路径列表
  {
    const { sb } = discoverySandbox('sub-a\nsub-b\n')
    const roots = await sb.discoverRemoteRepoRoots(remote)
    check(JSON.stringify(roots) === '["/data/work/sub-a","/data/work/sub-b"]', 'C4 子仓库 → 远端绝对路径列表')
  }

  // C5 缓存：60s 内第二次调用 0 次扫描
  {
    const { sb, rec } = discoverySandbox('sub-a\n')
    await sb.discoverRemoteRepoRoots(remote)
    await sb.discoverRemoteRepoRoots(remote)
    check(rec.pooled.length === 1, 'C5 60s TTL 内重复查询不再扫描（面板轮询友好）')
  }

  // C6 选中的 repoRoot（镜像路径）→ 远端路径
  {
    const sbSel = selectSandbox()
    check(sbSel.selectedRemoteDirOf(remote, '') === '/data/work', 'C6 无 repoRoot → 工作区根（0 额外开销）')
    check(sbSel.selectedRemoteDirOf(remote, undefined) === '/data/work', 'C7 repoRoot=undefined → 工作区根')
    const selected = sbSel.selectedRemoteDirOf(remote, 'C:/mirror/sub-b')
    check(selected === '/data/work/sub-b', 'C8 镜像路径 → 远端子仓库路径（' + selected + '）')
    let threw = null
    try { sbSel.selectedRemoteDirOf(remote, 'C:/elsewhere/x') } catch (e) { threw = e }
    check(threw && threw.code === 'bad-request', 'C9 不在镜像下的 repoRoot → bad-request（不静默回落到根）')
  }
}

// ─────────────────────── D. 变异负向控制 ───────────────────────
{
  console.log('D. 变异控制')
  const sb = parseSandbox()
  // 去掉 NOTREPO 过滤后，脏输出会被当成仓库名
  const broken = DISCOVERY_BLOCK.replace('      if (line === "NOTREPO") continue;\n', '')
  check(broken !== DISCOVERY_BLOCK, 'D1 变异有效：移除 NOTREPO 过滤')
  const brokenParse = new Function([broken, 'return parseRepoScanOutput;'].join('\n'))()
  check(JSON.stringify(brokenParse('NOTREPO\n')) === '["NOTREPO"]', 'D2 变异版会把 NOTREPO 当仓库名（说明 A2 断言确实有效）')
  // 去掉"含空白则拒绝"这一条后，含空白的行会漏进来
  const broken2 = new Function([DISCOVERY_BLOCK.replace('      if (/\\s/.test(line) || line === "." || line === ".." || line.indexOf("..") >= 0) continue;\n', ''), 'return parseRepoScanOutput;'].join('\n'))()
  check(JSON.stringify(broken2('sub a\n')) === '["sub a"]', 'D3 变异版接受含空白行（说明 A8 断言确实有效）')
    check(JSON.stringify(sb.parseRepoScanOutput('sub a\n')) === '[]', 'D4 正式版仍拒绝含空白行')
}

console.log('')
console.log('  结果: ' + pass + ' 通过, ' + fail + ' 失败')
if (fail > 0) process.exitCode = 1