/**
 * `git.repositories` 接管回归测试（better-sidebar 0.36.0 新增端点）—— 本插件 2.4.59。
 *
 * 上游语义（lib/index.js 的 `"git.repositories"` → repositories(cwd)）：
 *   · 发现：directRepoRoot(cwd)（rev-parse --show-toplevel）+ BFS（深度 ≤4、每层 ≤200、
 *     跳过 . 开头与 node_modules、.git 为目录/文件/链接都算）—— 顺序为根仓库在前、其余按广度优先；
 *   · 每个根一份 repositorySummary：{ root, name, kind: repository|worktree|submodule, parentRoot?,
 *     head?: { type: branch|tag|commit, name, hash }, upstream?, ahead?, behind?, hasRemotes }；
 *     单根探测失败跳过（不是整棵树失败）。
 * 不接管的话，远程工作区会拿**本地镜像**去列仓库（镜像里通常没有 .git，Repositories 树是空的）。
 * 远程返回的 root / parentRoot 必须映射回本地镜像路径（客户端会把 root 当 repoRoot 传回）。
 *
 * 分五段：A 纯函数；B 远端分支（假 SSH）；C 本地分支（真实临时 git 仓库）；D 接线；E 变异控制。
 */
import { readFileSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs'
import { readdir, realpath } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname, basename, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(root + '/lib/index.js', 'utf8')

let pass = 0, fail = 0
const check = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) } }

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
const LINE = (marker) => {
  const i = src.indexOf(marker)
  if (i < 0) throw new Error(marker + ' not found')
  return src.slice(src.lastIndexOf('\n', i) + 1, src.indexOf('\n', i + 1))
}
const GIT_READ_ENV = (() => {
  const m = /const GIT_READ_ENV = "([^"]+)"/.exec(src)
  if (!m) throw new Error('GIT_READ_ENV not found')
  return m[1]
})()

const DISCOVERY_BLOCK = (() => {
  const a = src.indexOf('const GIT_DISCOVERY_MAX_DEPTH')
  const b = src.indexOf('async function gitStatusRemote')
  if (a < 0 || b < 0) throw new Error('找不到多仓库发现块')
  return src.slice(a, b)
})()
const NEW_BLOCK = (() => {
  const a = src.indexOf('const REPO_SUMMARY_MARK')
  const b = src.indexOf('GIT_METHODS.forEach(function (m)')
  if (a < 0 || b < 0 || b <= a) throw new Error('找不到 git.repositories 实现段')
  return src.slice(src.lastIndexOf('\n', a) + 1, b)
})()

/** 沙箱：装发现块 + repositories 实现块及依赖；runPooled / runGitLocal 由外部提供。 */
function repoApi(deps) {
  const code = [
    DISCOVERY_BLOCK,
    'const cacheEpochs = new Map();',
    'const gitDiscoveryCache = new Map();',
    grab(src, 'function profileKey'),
    grab(src, 'function cacheEpoch'),
    grab(src, 'function lruGet'),
    grab(src, 'function lruPut'),
    grab(src, 'function normalizeCachePath'),
    grab(src, 'function shellQuote'),
    grab(src, 'function shellQuotePath'),
    grab(src, 'function posixPathIdentity'),
    grab(src, 'function localPathIdentity'),
    grab(src, 'function posixDirname'),
    grab(src, 'function parsePorcelainV2Z'),
    grab(src, 'function mirrorRootOf'),
    deps.mutateBlock ? deps.mutateBlock(NEW_BLOCK) : NEW_BLOCK,
    'return { gitRepositoriesRemote, gitRepositoriesLocal, posixResolveRemotePath, summarizeRepoStatus, parseRepoSummaryBlocks, buildRepoSummaryScript, localRepositorySummary, discoverRemoteRepoRoots };'
  ].join('\n')
  return new Function(
    'join', 'dirname', 'basename', 'resolvePath', 'readdir', 'realpath',
    'runPooled', 'runGitLocal', 'GIT_READ_ENV',
    code
  )(
    join, dirname, basename, resolvePath, deps.readdir || readdir, deps.realpath || realpath,
    deps.runPooled || (async () => ({ ok: true, stdout: '', stderr: '' })),
    deps.runGitLocal || (async () => ''),
    GIT_READ_ENV
  )
}

const MARK = '@@DSH_GR@@'
const OID1 = '1'.repeat(40)
const OID2 = '2'.repeat(40)
const OID3 = '3'.repeat(40)
const conn = (o) => Object.assign({
  profile: { id: 'p1', host: '<host>', user: '<user>', keyPath: '<key>' },
  remoteDir: '/data/work',
  ws: { mirrorPath: 'C:/mirror' },
  remoteInfo: { remotePath: '/data/work' }
}, o || {})

const statusBranch = (oid, branch, extra) => ['# branch.oid ' + oid, '# branch.head ' + branch].concat(extra || []).join('\u0000') + '\u0000'
const BLOCK = (i, b) => {
  if (b.fail) return MARK + ' BEGIN ' + i + '\n' + MARK + ' FAIL'
  return [
    MARK + ' BEGIN ' + i,
    MARK + ' LOC', (b.loc || []).join('\n'),
    MARK + ' STATUS', b.status || '',
    MARK + ' REMOTES', b.remotes || '',
    MARK + ' TAGS', b.tags || '',
    MARK + ' END'
  ].join('\n')
}

// ---------------------------------------------------------------------------
console.log('\nA. 纯函数')
// ---------------------------------------------------------------------------
{
  const api = repoApi({})
  check(api.posixResolveRemotePath('/data/work', '.git') === '/data/work/.git', 'A1 相对 git-dir 接到根上')
  check(api.posixResolveRemotePath('/data/work/sub', '../.git') === '/data/work/.git', 'A2 .. 折叠')
  check(api.posixResolveRemotePath('/data/work', '/data/main/.git') === '/data/main/.git', 'A3 绝对路径原样归一')
  check(api.posixResolveRemotePath('/data/work/', './a//b/') === '/data/work/a/b', 'A4 多余斜杠与点被清掉')
  check(api.posixResolveRemotePath('', '/') === '/', 'A5 根路径保持 /')

  const s1 = api.summarizeRepoStatus(statusBranch(OID1, 'main', ['# branch.upstream origin/main', '# branch.ab +2 -1']), '')
  check(s1.head && s1.head.type === 'branch' && s1.head.name === 'main' && s1.head.hash === OID1, 'A6 分支头：type/name/完整 hash')
  check(s1.upstream === 'origin/main' && s1.ahead === 2 && s1.behind === 1, 'A7 upstream / ahead / behind 来自 porcelain=v2')

  const s2 = api.summarizeRepoStatus(statusBranch('(initial)', 'main'), '')
  check(s2.head && s2.head.type === 'branch' && s2.head.hash === '', 'A8 初始分支（oid=(initial)）hash 记空串（上游同）')
  check(!('upstream' in s2) && !('ahead' in s2) && !('behind' in s2), 'A9 没给的字段不出现（不是 undefined / null）')

  const detached = '# branch.oid ' + OID2 + '\u0000# branch.head (detached)\u0000'
  const s3 = api.summarizeRepoStatus(detached, 'v1.2.0\n')
  check(s3.head && s3.head.type === 'tag' && s3.head.name === 'v1.2.0' && s3.head.hash === OID2, 'A10 游离 HEAD 且指向 tag → { type: tag }')
  const s4 = api.summarizeRepoStatus(detached, '')
  check(s4.head && s4.head.type === 'commit' && s4.head.name === OID2.slice(0, 8) && s4.head.hash === OID2, 'A11 游离 HEAD 无 tag → commit 短 hash（前 8 位）')
  const s5 = api.summarizeRepoStatus(detached, '\n  \nv9\nother\n')
  check(s5.head && s5.head.type === 'tag' && s5.head.name === 'v9', 'A12 tag 取第一个非空行（跳过前导空行）')
  const s6 = api.summarizeRepoStatus('# branch.head main\u0000', '')
  check(s6.head && s6.head.type === 'branch' && s6.head.name === 'main' && s6.head.hash === '', 'A13 缺 oid 时仍给分支头（hash 为空串）')
}

{
  const api = repoApi({})
  const out = [
    BLOCK(0, { loc: ['.git', '.git', ''], status: statusBranch(OID1, 'main', ['# branch.upstream origin/main', '# branch.ab +0 -0']), remotes: 'origin\nupstream\n', tags: '' }),
    BLOCK(1, { fail: true }),
    BLOCK(2, { loc: ['../.git/modules/x', '/data/main/.git', '/data/main'], status: '# branch.oid ' + OID3 + '\u0000# branch.head (detached)\u0000', remotes: '', tags: 'v2\n' })
  ].join('\n')
  const blocks = api.parseRepoSummaryBlocks(out)
  check(blocks.length === 3, 'A14 解析出 3 块（含 FAIL 块，位置一一对应）')
  check(blocks[0].ok === true && blocks[0].loc === '.git\n.git' && blocks[0].remotes.split('\n')[0] === 'origin', 'A15 LOC / REMOTES 分段正确')
  check(blocks[0].status.indexOf('# branch.head main') > 0 && blocks[0].status.indexOf('\u0000') > 0, 'A16 STATUS 里的 NUL 与内容原样保留')
  check(blocks[0].tags === '', 'A17 空 TAGS 段得到空串')
  check(blocks[1].ok === false, 'A18 FAIL 块标记 ok=false')
  check(blocks[2].ok === true && blocks[2].loc.split('\n')[2] === '/data/main' && blocks[2].tags === 'v2', 'A19 后续块互不串扰')
  check(api.parseRepoSummaryBlocks('').length === 0 && api.parseRepoSummaryBlocks('garbage\nno markers').length === 0, 'A20 无标记 → 空列表')
}

{
  const api = repoApi({})
  const script = api.buildRepoSummaryScript(['/data/work/sub-a', "/data/work/it's"])
  check(script.split('\n')[0] === 'export ' + GIT_READ_ENV, 'A21 脚本先导出只读 git 环境（禁终端提示/不动 index 锁/不懒拉取）')
  check(script.indexOf('@@DSH_GR@@ BEGIN 0') > 0 && script.indexOf('@@DSH_GR@@ BEGIN 1') > 0, 'A22 每个根一节，按序号 BEGIN')
  check(script.indexOf("'/data/work/it'\\''s'") > 0, 'A23 路径含单引号被 shell 转义')
  check(script.indexOf('rev-parse --git-dir --git-common-dir --show-superproject-working-tree') > 0, 'A24 位置探测三项一次取（同上游 repositoryLocation）')
  check(script.indexOf('status --porcelain=v2 --branch -z --untracked-files=no') > 0, 'A25 status 形状与参数对齐上游（--untracked-files=no）')
  check(script.indexOf(' tag --points-at HEAD') > 0, 'A26 游离 HEAD 时取指向 HEAD 的 tag')
  check((script.match(/dsh-rs-repo\.\$\$/g) || []).length === 1, 'A27 临时文件按 $$ 隔离（子 shell 并发不串文件）')
  check((script.match(/rm -f /g) || []).length === 2, 'A28 每个根的临时文件都清理')
  check(script.indexOf('FAIL') > 0, 'A29 单根探测失败有 FAIL 分支（不让整条脚本失败）')
  check(script.split('\n').length <= 40, 'A30 命令长度可控（' + script.split('\n').length + ' 行 / 2 根）')
}

// ---------------------------------------------------------------------------
console.log('\nB. 远端分支（假 SSH）')
// ---------------------------------------------------------------------------
function remoteFixture(f) {
  const rec = { pooled: [], profiles: [], kinds: [] }
  const runPooled = async (profile, cmd, _a, _b, _c, _d, kind) => {
    const text = String(cmd)
    rec.pooled.push(text)
    rec.profiles.push(profile && profile.id)
    rec.kinds.push(kind)
    if (text.indexOf('dsh-rs-scan') >= 0) return { ok: true, stdout: f.scan === undefined ? 'NOTREPO\n' : f.scan, stderr: '' }
    if (text.indexOf('rev-parse --show-toplevel') >= 0) return { ok: true, stdout: f.top === undefined ? '' : f.top, stderr: '' }
    if (text.indexOf('@@DSH_GR@@') >= 0) {
      if (f.summaryError) return { ok: false, stdout: '', stderr: '', error: 'ssh down', exitCode: 255 }
      return { ok: true, stdout: typeof f.summary === 'function' ? f.summary(rec) : (f.summary || ''), stderr: '' }
    }
    return { ok: true, stdout: '', stderr: '' }
  }
  return { api: repoApi({ runPooled }), rec }
}

{
  // 工作区根就是一个仓库
  const summary = BLOCK(0, {
    loc: ['.git', '.git', ''],
    status: statusBranch(OID1, 'feature/x', ['# branch.upstream origin/feature/x', '# branch.ab +2 -1']),
    remotes: 'origin\n',
    tags: ''
  })
  const { api, rec } = remoteFixture({ top: '/data/work\n', scan: 'NOTREPO\n', summary })
  const res = await api.gitRepositoriesRemote(conn())
  check(res.length === 1, 'B1 单仓库工作区 → 1 条摘要')
  const e = res[0]
  check(e.root === 'C:/mirror' && e.name === 'work' && e.kind === 'repository', 'B2 根路径映射回**本地镜像路径**，name 是目录名，kind=repository')
  check(e.head && e.head.type === 'branch' && e.head.name === 'feature/x' && e.head.hash === OID1, 'B3 head 字段与上游同形')
  check(e.upstream === 'origin/feature/x' && e.ahead === 2 && e.behind === 1, 'B4 跟踪关系带上')
  check(e.hasRemotes === true && !('parentRoot' in e), 'B5 hasRemotes=true，无父仓库时没有 parentRoot 键')
  check(rec.pooled.length === 3, 'B6 首次共 3 次往返：扫描 + toplevel 探测 + 摘要脚本')
  check(rec.pooled[0].indexOf('dsh-rs-scan') >= 0 && rec.pooled[1].indexOf('rev-parse --show-toplevel') >= 0, 'B7 扫描与 toplevel 探测先发')
  check(rec.pooled[1].indexOf("'/data/work'") > 0, 'B8 toplevel 探测跑在工作区根')
  check(rec.pooled[2].indexOf('@@DSH_GR@@ BEGIN 0') > 0 && rec.pooled[2].indexOf("'/data/work'") > 0, 'B9 摘要脚本只含一个根（工作区根去重后）')
  check(rec.kinds.every((k) => k === 'git') && rec.profiles.every((p) => p === 'p1'), 'B10 三次调用都走 pooled git 通道、用同一连接')
}

{
  // 工作区根不是仓库：多个子仓库 + 一个 submodule（parentRoot 映射）
  const summary = [
    BLOCK(0, { loc: ['.git', '.git', ''], status: statusBranch(OID1, 'main'), remotes: 'origin\n', tags: '' }),
    BLOCK(1, { loc: ['../.git/modules/sub-b', '../.git/modules/sub-b', '/data/work/sub-a'], status: '# branch.oid ' + OID2 + '\u0000# branch.head (detached)\u0000', remotes: '', tags: 'v2.0\n' })
  ].join('\n')
  const { api } = remoteFixture({ top: '', scan: 'sub-a\nsub-a/sub-b\n', summary })
  const res = await api.gitRepositoriesRemote(conn())
  check(res.length === 2, 'B11 多仓库发现 → 2 条摘要')
  const expA = join('C:/mirror', 'sub-a')
  const expB = join('C:/mirror', 'sub-a', 'sub-b')
  check(res[0].root === expA && res[0].name === 'sub-a' && res[0].kind === 'repository', 'B12 第一个子仓库 root 映射到镜像子目录')
  check(res[0].head && res[0].head.type === 'branch' && res[0].head.name === 'main' && res[0].head.hash === OID1, 'B13 子仓库分支头正确')
  check(res[0].hasRemotes === true && res[0].upstream === undefined, 'B14 有远端、无 upstream（不凭空造字段）')
  check(res[1].root === expB && res[1].name === 'sub-b' && res[1].kind === 'submodule', 'B15 submodule：kind=submodule')
  check(res[1].parentRoot === expA, 'B16 parentRoot 也映射回镜像路径，并指向同一批发现到的父仓库')
  check(res[1].head && res[1].head.type === 'tag' && res[1].head.name === 'v2.0' && res[1].head.hash === OID2, 'B17 游离 HEAD 指向 tag → type=tag')
  check(res[1].hasRemotes === false, 'B18 无远端 → hasRemotes=false')
  check(res.every((r) => String(r.root).indexOf('/data/work') < 0), 'B19 返回里不出现任何远端路径（客户端只认镜像路径）')
}

{
  // 游离 HEAD 无 tag → commit 短 hash
  const summary = BLOCK(0, { loc: ['.git', '.git', ''], status: '# branch.oid ' + OID3 + '\u0000# branch.head (detached)\u0000', remotes: '', tags: '' })
  const { api } = remoteFixture({ top: '/data/work\n', scan: 'NOTREPO\n', summary })
  const res = await api.gitRepositoriesRemote(conn())
  check(res.length === 1 && res[0].head && res[0].head.type === 'commit' && res[0].head.name === OID3.slice(0, 8) && res[0].head.hash === OID3,
    'B20 游离 HEAD 无 tag → { type: commit, name: 前 8 位 }')
}

{
  // linked worktree：git-dir 与 common-dir 不同 → kind=worktree，parentPath=dirname(common-dir)
  const summary = [
    BLOCK(0, { loc: ['/data/work/main/.git/worktrees/wt2', '/data/work/main/.git', ''], status: statusBranch(OID1, 'topic'), remotes: 'origin\n', tags: '' }),
    BLOCK(1, { loc: ['.git', '.git', ''], status: statusBranch(OID1, 'main'), remotes: 'origin\n', tags: '' })
  ].join('\n')
  const { api } = remoteFixture({ top: '/data/work/wt2\n', scan: 'main\n', summary })
  const res = await api.gitRepositoriesRemote(conn())
  check(res.length === 2 && res[0].kind === 'worktree', 'B21 linked worktree → kind=worktree')
  check(res[0].parentRoot === join('C:/mirror', 'main'), 'B22 worktree 的 parentRoot 指向 common-dir 所在主工作树（已发现时）')
  check(res[1].kind === 'repository' && !('parentRoot' in res[1]), 'B23 主仓库本身仍是普通 repository')
}

{
  // 去重：toplevel 与扫描结果指向同一仓库
  const summary = BLOCK(0, { loc: ['.git', '.git', ''], status: statusBranch(OID1, 'main'), remotes: 'origin\n', tags: '' })
  const { api, rec } = remoteFixture({ top: '/data/work/sub\n', scan: 'sub\n', summary })
  const res = await api.gitRepositoriesRemote(conn())
  check(res.length === 1 && res[0].root === join('C:/mirror', 'sub'), 'B24 toplevel 与扫描重复 → 只保留一条（顶层优先）')
  check(rec.pooled[2].indexOf('BEGIN 0') > 0 && rec.pooled[2].indexOf('BEGIN 1') < 0, 'B25 摘要脚本里同样只有一根（不浪费往返）')
}

{
  // 单根 FAIL 跳过；全部 FAIL → []；SSH 失败 → git-error
  const summary = [BLOCK(0, { loc: ['.git', '.git', ''], status: statusBranch(OID1, 'main'), remotes: '', tags: '' }), BLOCK(1, { fail: true })].join('\n')
  const { api } = remoteFixture({ top: '', scan: 'a\nb\n', summary })
  const res = await api.gitRepositoriesRemote(conn())
  check(res.length === 1 && res[0].name === 'a', 'B26 探测失败的那根被跳过（不是整棵树失败）')

  const allFail = remoteFixture({ top: '', scan: 'a\n', summary: BLOCK(0, { fail: true }) })
  const r2 = await allFail.api.gitRepositoriesRemote(conn())
  check(Array.isArray(r2) && r2.length === 0, 'B27 全部失败 → []')

  const err = remoteFixture({ top: '/data/work\n', scan: 'NOTREPO\n', summaryError: true })
  let threw = null
  try { await err.api.gitRepositoriesRemote(conn()) } catch (e) { threw = e }
  check(!!threw && threw.code === 'git-error' && String(threw.message).indexOf('ssh down') >= 0, 'B28 摘要脚本 SSH 失败 → 抛 git-error（透出原因）')
}

{
  // 没有任何仓库 → 不发摘要脚本
  const { api, rec } = remoteFixture({ top: '', scan: 'NOTREPO\n' })
  const res = await api.gitRepositoriesRemote(conn())
  check(Array.isArray(res) && res.length === 0, 'B29 没有仓库 → []')
  check(rec.pooled.length === 2 && rec.pooled.every((c) => c.indexOf('@@DSH_GR@@') < 0), 'B30 没有仓库时不发摘要脚本（只扫描 + 探测各一次）')
}

{
  // 扫描缓存：60s 内第二次调用不再扫描（面板轮询友好）
  const summary = BLOCK(0, { loc: ['.git', '.git', ''], status: statusBranch(OID1, 'main'), remotes: '', tags: '' })
  const { api, rec } = remoteFixture({ top: '/data/work\n', scan: 'NOTREPO\n', summary })
  await api.gitRepositoriesRemote(conn())
  const before = rec.pooled.filter((c) => c.indexOf('dsh-rs-scan') >= 0).length
  await api.gitRepositoriesRemote(conn())
  const after = rec.pooled.filter((c) => c.indexOf('dsh-rs-scan') >= 0).length
  check(before === 1 && after === 1, 'B31 第二次调用复用仓库发现缓存（扫描不重复发）')
  check(rec.pooled.filter((c) => c.indexOf('@@DSH_GR@@') >= 0).length === 2, 'B32 摘要每次重取（HEAD/状态是活的）')
}

// ---------------------------------------------------------------------------
console.log('\nC. 本地分支（真实临时 git 仓库）')
// ---------------------------------------------------------------------------
const gitSync = (cwd, args) => spawnSync('git', ['-C', cwd, '--no-pager', '-c', 'color.ui=false', ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
const realRunGitLocal = async (dir, args) => {
  const r = gitSync(dir, args)
  if (r.status !== 0) throw { code: 'git-error', message: String(r.stderr || r.stdout || '').trim() || ('git exited ' + r.status) }
  return r.stdout
}
const canonPath = (p) => {
  try { return realpathSync.native(p) } catch (e) { return realpathSync(p) }
}
const base = mkdtempSync(join(tmpdir(), 'dsh-0360-repos-'))
try {
  if (spawnSync('git', ['--version'], { encoding: 'utf8' }).status !== 0) {
    console.log('  · SKIP：本机没有 git（不算失败）')
  } else {
    const ws = join(base, 'ws')
    mkdirSync(ws)
    const initRepo = (dir) => {
      mkdirSync(dir, { recursive: true })
      gitSync(dir, ['init', '-q'])
      gitSync(dir, ['symbolic-ref', 'HEAD', 'refs/heads/main'])
      writeFileSync(join(dir, 'a.txt'), 'hello\n')
      gitSync(dir, ['-c', 'user.name=T', '-c', 'user.email=t@example.com', 'add', '-A'])
      gitSync(dir, ['-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'init'])
    }
    const repoA = join(ws, 'sub-a')
    initRepo(repoA)
    gitSync(repoA, ['remote', 'add', 'origin', 'https://example.invalid/a.git'])
    const headA = gitSync(repoA, ['rev-parse', 'HEAD']).stdout.trim()
    const nested = join(repoA, 'nested')
    initRepo(nested)
    const headNested = gitSync(nested, ['rev-parse', 'HEAD']).stdout.trim()
    const tagged = join(ws, 'tagged')
    initRepo(tagged)
    const headTagged = gitSync(tagged, ['rev-parse', 'HEAD']).stdout.trim()
    gitSync(tagged, ['tag', 'v9'])
    gitSync(tagged, ['checkout', '-q', '--detach'])
    // 噪声目录：. 开头与 node_modules 必须被跳过
    mkdirSync(join(ws, '.hidden-repo', '.git'), { recursive: true })
    mkdirSync(join(ws, 'node_modules', 'pkg', '.git'), { recursive: true })

    const api = repoApi({ runGitLocal: realRunGitLocal })
    const res = await api.gitRepositoriesLocal(ws)
    check(res.length === 3, 'C1 发现 3 个仓库（.hidden-repo 与 node_modules 被跳过；BFS 顺序）')
    check(res.map((r) => r.name).join(',') === 'sub-a,tagged,nested', 'C2 顺序对齐上游 BFS：同层按名字排序、再下一层（' + res.map((r) => r.name).join(',') + '）')
    const a = res[0]
    check(canonPath(a.root) === canonPath(repoA) && a.kind === 'repository', 'C3 root 是真实仓库根（规范化后一致），kind=repository')
    check(a.head && a.head.type === 'branch' && a.head.name === 'main' && a.head.hash === headA, 'C4 head = { type: branch, name: main, hash: 完整 sha }')
    check(a.hasRemotes === true && !('upstream' in a) && !('ahead' in a) && !('behind' in a), 'C5 有 origin 无 upstream → hasRemotes=true，跟踪字段缺席')
    const t = res[1]
    check(t.head && t.head.type === 'tag' && t.head.name === 'v9' && t.head.hash === headTagged, 'C6 游离 HEAD 指向 tag → type=tag（真 git tag --points-at HEAD）')
    check(t.hasRemotes === false, 'C7 无远端 → hasRemotes=false')
    const n = res[2]
    check(canonPath(n.root) === canonPath(nested) && n.head && n.head.hash === headNested, 'C8 嵌套仓库（vendored）同样被发现并给出真实 HEAD')

    const empty = join(base, 'empty-ws')
    mkdirSync(empty)
    const none = await api.gitRepositoriesLocal(empty)
    check(Array.isArray(none) && none.length === 0, 'C9 不是仓库且没有子仓库 → []')

    // 工作区是仓库子目录：toplevel 指向仓库根
    const subDir = join(repoA, 'deep', 'inner')
    mkdirSync(subDir, { recursive: true })
    const fromSub = await api.gitRepositoriesLocal(subDir)
    check(fromSub.length === 1 && canonPath(fromSub[0].root) === canonPath(repoA), 'C10 工作区在仓库子目录里 → 直接仓库根（toplevel）被纳入')
  }
} finally {
  try { rmSync(base, { recursive: true, force: true }) } catch (e) {}
}

// ---------------------------------------------------------------------------
console.log('\nD. 接线与分发语义')
// ---------------------------------------------------------------------------
{
  const m = src.match(/const GIT_METHODS = \[([^\]]+)\]/)
  const methods = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : []
  check(methods.includes('repositories'), 'D1 GIT_METHODS 注册了 repositories')
  check(methods.filter((x) => x === 'repositories').length === 1, 'D2 只注册一次')
  check(/GIT_METHODS\.forEach\(function \(m\) \{[\s\S]{0,200}?path: "\/sidebar\/api\/git\." \+ m/.test(src), 'D3 路由注册循环用 GIT_METHODS（repositories 自动获得 /sidebar/api/git.repositories）')
  const start = src.indexOf('case "repositories": {')
  check(start > 0, 'D4 handler 有 case "repositories"')
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') { depth--; if (depth === 0) break } }
  const caseText = src.slice(src.indexOf('{', start) + 1, i)
  check(/effective \? await gitRepositoriesRemote\(remote\) : await gitRepositoriesLocal\(localCwd\)/.test(caseText),
    'D5 分发：远端走 gitRepositoriesRemote(**工作区根** remote)，本地走 gitRepositoriesLocal(会话 cwd)')

  // 真跑 case 块：即使客户端带了选中的 repoRoot（effective 更窄），发现仍用工作区根 remote
  const body = caseText.replace(/\bbreak;\s*$/m, '')
  const calls = []
  const fn = new Function('effective', 'remote', 'localCwd', 'gitRepositoriesRemote', 'gitRepositoriesLocal',
    'return (async () => { let value;' + body + '\nreturn value; })();')
  const wsCtx = { remoteDir: '/data/work' }
  const selectedCtx = { remoteDir: '/data/work/sub-a' }
  const out = await fn(selectedCtx, wsCtx, '', async (r) => { calls.push(['remote', r]); return [{ root: 'x' }] }, async (c) => { calls.push(['local', c]); return []; })
  check(calls.length === 1 && calls[0][0] === 'remote' && calls[0][1] === wsCtx,
    'D6 带 repoRoot 时仍用**会话工作区根**做发现（与上游 gitCwdOf(payload) 同口径，不让选中项缩小范围）')
  check(Array.isArray(out) && out.length === 1 && out[0].root === 'x', 'D7 返回值原样透传')
  const callsL = []
  const outL = await fn(null, wsCtx, '/local/cwd', async () => [], async (c) => { callsL.push(c); return [{ root: 'l' }] })
  check(callsL.length === 1 && callsL[0] === '/local/cwd' && outL[0].root === 'l', 'D8 本地会话走 gitRepositoriesLocal(会话 cwd)')
}

// ---------------------------------------------------------------------------
console.log('\nE. 变异控制')
// ---------------------------------------------------------------------------
{
  const noRoute = src.replace('"history", "repositories", "publish", "init"', '"history", "publish", "init"')
  check(noRoute !== src && !/const GIT_METHODS = [^\n]*"repositories"/.test(noRoute), 'E1 删掉 repositories 注册 → D1 失配')

  const brokenPath = repoApi({ mutateBlock: (b) => b.replace('if (part === "..") { out.pop(); continue; }', 'if (false) { out.pop(); continue; }') })
  check(brokenPath.posixResolveRemotePath('/data/work/sub', '../.git') !== '/data/work/.git', 'E2 去掉 .. 折叠后归一结果走样（说明 A2 断言有牙）')

  const brokenStatus = repoApi({ mutateBlock: (b) => b.replace('info.head = tag !== undefined ? { type: "tag", name: tag, hash: oid } : { type: "commit", name: oid.slice(0, 8), hash: oid };', 'info.head = { type: "commit", name: oid.slice(0, 8), hash: oid };') })
  const mutS = brokenStatus.summarizeRepoStatus('# branch.oid ' + OID2 + '\u0000# branch.head (detached)\u0000', 'v1.2.0\n')
  check(mutS.head && mutS.head.type === 'commit', 'E3 去掉 tag 分支后游离 HEAD 不再识别 tag（说明 A10 断言有牙）')

  // 变异：返回的 root 不映射回镜像路径
  const rec = { pooled: [] }
  const runPooled = async (profile, cmd) => {
    const text = String(cmd)
    rec.pooled.push(text)
    if (text.indexOf('dsh-rs-scan') >= 0) return { ok: true, stdout: 'NOTREPO\n', stderr: '' }
    if (text.indexOf('rev-parse --show-toplevel') >= 0) return { ok: true, stdout: '/data/work\n', stderr: '' }
    if (text.indexOf('@@DSH_GR@@') >= 0) return { ok: true, stdout: BLOCK(0, { loc: ['.git', '.git', ''], status: statusBranch(OID1, 'main'), remotes: '', tags: '' }), stderr: '' }
    return { ok: true, stdout: '', stderr: '' }
  }
  const mutated = repoApi({ runPooled, mutateBlock: (b) => b.replace('root: mirrorRootOf(wsRemote.ws, wsRemote.remoteInfo, root),', 'root: root,') })
  const r = await mutated.gitRepositoriesRemote(conn())
  check(r.length === 1 && r[0].root === '/data/work', 'E4 去掉镜像映射后 root 直接是远端路径（说明 B2/B19 断言有牙）')
}

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败')
process.exit(fail === 0 ? 0 : 1)
