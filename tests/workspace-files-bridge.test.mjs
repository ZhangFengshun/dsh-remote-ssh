// DSH 0.4 内置文件侧栏（dsh-client-ui-sidebar-files + dsh-api-workspace-files）远程工作区支持（2.4.70）。
//
// 背景：DSH 0.4 自带「文件」页签走 Typert RPC `workspaceFiles.*`（宿主服务 dsh-api-workspace-files），
// 不经过 dsh-better-sidebar 的 `/sidebar/api/fs.*` HTTP 路由。宿主对本地 host 用 `this.ctx.fs`，
// 而 ctx.fs 读桥（#29）是「本地优先」：远程工作区的镜像目录本地存在（占位 README.md + .remote-ssh.json），
// 于是 list(镜像根) 命中本地镜像 → 页签只列出 README.md。
//
// 修法：只包 workspaceFiles 服务（不动 ctx.fs 的本地优先契约）：
//   - 包 withHostAccess：本地 host 时给上游一个「远端视图 fs」（镜像路径走远端，其余委托 ctx.fs）；
//   - 包 search：镜像路径走远程带类型文件名搜索，其余委托；
//   - changes 不包（走 ctx.fs 读桥，本地 watch / 合成远端 target 已是 noop watch）。
//
// 四层：
//   A. follow 探测命令（stat 跟随链接 / lstat 不跟随；POSIX + Windows）
//   B. makeMirrorFsReader.statFollow（假 runner）
//   C. installWorkspaceFilesBridge（假 workspaceFiles 服务 + 假远端文件系统 + 假本地 ctx.fs）：
//      视图方法、上游形状的 list/read、search 拦截、权限护栏、恢复、本地零回归
//   D. 接线与静态断言 + 远程带类型搜索（remoteTypedSearch / typed remoteGlob）
import { readFileSync } from 'node:fs'
import { resolve as resolvePath, posix, win32 } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const src = readFileSync(root + '/lib/index.js', 'utf8')

function grab(name) {
  const start = src.indexOf(name)
  if (start < 0) throw new Error(name + ' not found')
  const declStart = src.lastIndexOf('\n', start)
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  return src.slice(declStart + 1, i + 1)
}
const pick = (re) => { const m = src.match(re); if (!m) throw new Error('missing ' + re); return m[0] }

const bridgeBlock = src.slice(
  src.indexOf('const FS_ENTRY_MARK'),
  src.indexOf('// 终端 wrapper 的 node 解析')
)
if (!bridgeBlock || bridgeBlock.length < 4000) throw new Error('读影子层 / workspaceFiles 桥代码块未找到')
const DSH_ST_MARK = /const DSH_ST_MARK = "([^"]*)"/.exec(src)[1]
const WIN_BLOCK = src.slice(src.indexOf('// ===== Windows 远程支持 ====='), src.indexOf('// ===== Windows 远程支持结束 ====='))

const api = new Function(
  'shellQuotePath', 'MAX_BYTES', 'sanitizeErrLine', 'DSH_ST_MARK', 'resolvePath', 'Buffer', 'TextDecoder',
  WIN_BLOCK + '\n' +
  grab('function shellQuote') + '\n' +
  grab('function shellQuotePath') + '\n' +
  grab('function sanitizeErrLine') + '\n' +
  grab('function parseStatFrame') + '\n' +
  grab('function statFrameSnippet') + '\n' +
  grab('function errSnippet') + '\n' +
  grab('function buildReadCommand') + '\n' +
  grab('function buildReadPageCommand') + '\n' +
  bridgeBlock +
  '\nreturn { FS_ENTRY_MARK, DSH_ST_MARK, buildRemoteEntryCommand, parseRemoteEntry, winEntryScript, makeMirrorFsReader, installFsReadBridge, installWorkspaceFilesBridge };'
)(
  (s) => "'" + String(s).replace(/'/g, "'\\''") + "'",
  4 * 1024 * 1024,
  (e) => String(e || '').trim(),
  DSH_ST_MARK,
  resolvePath,
  Buffer,
  TextDecoder,
)

let pass = 0, fail = 0
const check = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) } }

// 路径按宿主平台解析（Windows 上 resolve('/mirror/w1') 是 'F:\\mirror\\w1'），
// 这样同一套断言在 Windows 开发机与 Linux CI 上都成立。
const W1_ROOT = resolvePath('/mirror/w1')
const P1 = (...parts) => resolvePath(W1_ROOT, ...parts)
const LOCAL_PROJ = resolvePath('/local/proj')
const PL = (...parts) => resolvePath(LOCAL_PROJ, ...parts)
const toSlash = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '')
const MIRROR = (absPath) => {
  const p = toSlash(absPath), r = toSlash(W1_ROOT)
  const a = process.platform === 'win32' ? p.toLowerCase() : p
  const b = process.platform === 'win32' ? r.toLowerCase() : r
  if (!(a === b || a.startsWith(b + '/'))) return null
  const rel = p.slice(r.length).replace(/^\/+/, '')
  return { profile: { id: 'p1' }, remotePath: '~/proj' + (rel ? '/' + rel : '') }
}

// ---------------------------------------------------------------------------
console.log('A · follow 探测命令（stat 跟随链接 / lstat 不跟随）')
{
  const lstatCmd = api.buildRemoteEntryCommand('/data/a b', false)
  const statCmd = api.buildRemoteEntryCommand('/data/a b', false, true)
  check(lstatCmd.includes('if [ -L "$f" ]') && lstatCmd.includes('elif [ -d "$f" ]'), 'lstat（默认）：先判 -L 再 -d')
  check(!statCmd.includes('-L "$f"') && statCmd.includes('if [ -d "$f" ]; then'), 'follow：去掉 -L 分支，直接 -d（-d/-f 都跟随符号链接）')
  check(statCmd.includes('elif [ -f "$f" ]') && statCmd.includes('elif [ -e "$f" ]') && statCmd.includes('__DSH_FSENTRY__ABSENT'), 'follow：仍区分 file / other / absent')
  check(statCmd.includes("'/data/a b'"), 'follow：路径仍按单引号转义')

  const winL = api.winEntryScript('C:\\work\\a.txt')
  const winF = api.winEntryScript('C:\\work\\a.txt', true)
  const decode = (cmd) => Buffer.from(String(cmd).split('-EncodedCommand ')[1] || '', 'base64').toString('utf16le')
  const sL = decode(winL), sF = decode(winF)
  check(sL.includes('ReparsePoint') && sL.includes('LINK') && !sL.includes('Directory]::Exists'), 'Windows lstat：原样（ReparsePoint → LINK）')
  check(sF.includes('[IO.Directory]::Exists($p)') && sF.includes('[IO.File]::Exists($p)') && sF.includes('Test-Path') && sF.includes("'__DSH_FSENTRY__ABSENT'"),
    'Windows follow：用 .NET Exists（跟随链接）判 DIR/FILE，再 Test-Path 分 OTHER/ABSENT')
  check(!sF.includes('ReparsePoint') && !sF.includes('LINK'), 'Windows follow：不再报 LINK')
}

// ---------------------------------------------------------------------------
console.log('B · makeMirrorFsReader.statFollow（假 runner）')
{
  const calls = []
  const runner = async (p, cmd) => {
    calls.push(cmd)
    if (cmd.includes('if [ -L "$f" ]')) return { ok: true, stdout: '__DSH_FSENTRY__LINK\n' }
    if (cmd.includes('if [ -d "$f" ]')) return { ok: true, stdout: '__DSH_FSENTRY__DIR\n' }
    return { ok: true, stdout: '__DSH_FSENTRY__ABSENT\n' }
  }
  const mirror = (absPath) => {
    const p = String(absPath).replace(/\\/g, '/')
    const r = W1_ROOT.replace(/\\/g, '/')
    if (p !== r && !p.startsWith(r + '/')) return null
    return { profile: { id: 'p1' }, remotePath: p === r ? '~/proj' : '~/proj/' + p.slice(r.length + 1) }
  }
  const reader = api.makeMirrorFsReader({ runner, resolveMirror: mirror })
  check(typeof reader.statFollow === 'function', 'reader 暴露 statFollow')
  const l = await reader.stat(P1('linkdir'))
  const f = await reader.statFollow(P1('linkdir'))
  check(l.ok && l.kind === 'symlink', 'stat：符号链接报 kind:symlink（lstat 语义不变）')
  check(f.ok && f.kind === 'directory', 'statFollow：跟随链接报目标类型（directory）')
  check(calls.length === 2 && calls[0].includes('if [ -L "$f" ]') && calls[1].includes('if [ -d "$f" ]; then') && !calls[1].includes('-L "$f"'),
    '两条命令形状：stat 带 -L，statFollow 不带')
}

// ---------------------------------------------------------------------------
console.log('C · installWorkspaceFilesBridge（假服务 + 假远端 + 假本地 ctx.fs）')

/** 假远端文件系统：返回 { runner, calls, bytesOf }。 */
function makeRemote() {
  const calls = []
  const M = api.DSH_ST_MARK
  const big = Buffer.alloc(2 * 1024 * 1024 + 16)
  for (let i = 0; i < big.length; i++) big[i] = i % 251
  const uni = Buffer.concat([
    Buffer.alloc(256 * 1024 - 1, 0x61),           // 'a' × (CHUNK-1)
    Buffer.from('中', 'utf8'),                     // 跨 256 KiB 块边界的三字节字符
    Buffer.from('尾巴\n', 'utf8'),
  ])
  const files = new Map([
    ['~/proj/hello.txt', { buf: Buffer.from('line1\nline2\n', 'utf8'), mtime: 100 }],
    ['~/proj/big.bin', { buf: big, mtime: 200 }],
    ['~/proj/uni.txt', { buf: uni, mtime: 300 }],
    ['~/proj/benchmarks/run.py', { buf: Buffer.from("print('hi')\n", 'utf8'), mtime: 400 }],
  ])
  const kinds = new Map([
    ['~/proj', { kind: 'directory' }],
    ['~/proj/benchmarks', { kind: 'directory' }],
    ['~/proj/docs', { kind: 'directory' }],
    ['~/proj/linkfile', { kind: 'symlink', follow: 'file', size: 12, mtime: 100 }],
    ['~/proj/linkdir', { kind: 'symlink', follow: 'directory' }],
    ['~/proj/broken', { kind: 'symlink', follow: 'absent' }],
  ])
  for (const [p, f] of files) kinds.set(p, { kind: 'file', size: f.buf.length, mtime: f.mtime })
  const listings = new Map([
    ['~/proj', [
      { name: 'benchmarks', type: 'directory', size: 0 },
      { name: 'docs', type: 'directory', size: 0 },
      { name: 'big.bin', type: 'file', size: big.length },
      { name: 'hello.txt', type: 'file', size: 12 },
      { name: 'linkdir', type: 'file', size: 0 },
      { name: 'linkfile', type: 'file', size: 0 },
    ]],
    ['~/proj/benchmarks', [{ name: 'run.py', type: 'file', size: 12 }]],
  ])
  const pathOf = (cmd) => {
    // shellQuotePath 保留前导 ~/（不放进引号）：f=~/'proj/x' 或 f='~/proj/x'
    const m = /(?:^|; )f=(~\/)?'([^']*)'/.exec(cmd)
    if (m) return (m[1] ? '~/' : '') + m[2]
    const cd = /cd (~\/)?'([^']*)'/.exec(cmd)
    return cd ? (cd[1] ? '~/' : '') + cd[2] : ''
  }
  const runner = async (p, cmd) => {
    calls.push(cmd)
    if (cmd.includes("-printf '%Y\\t%f\\t%s\\n'")) {
      const target = pathOf(cmd)
      if (target === '~/proj/boom') return { ok: false, stdout: '', stderr: 'ssh: connection lost', error: 'ssh: connection lost' }
      const list = listings.get(target)
      if (!list) return { ok: false, stdout: '', stderr: '__DSH_ERR__ cannot cd', exitCode: 1 }
      const y = (e) => (e.type === 'directory' ? 'd' : 'f')
      return { ok: true, stdout: list.map((e) => y(e) + '\t' + e.name + '\t' + (e.size || 0)).join('\n') + '\n' }
    }
    if (cmd.includes('__DSH_FSENTRY__')) {
      const target = pathOf(cmd)
      const follow = !cmd.includes('if [ -L "$f" ]')
      if (target === '~/proj/ioerr') return { ok: true, stdout: '__DSH_FSENTRY__ERR:Permission denied\n' }
      const k = kinds.get(target)
      if (!k) return { ok: true, stdout: '__DSH_FSENTRY__ABSENT\n' }
      if (k.kind === 'symlink') {
        if (!follow) return { ok: true, stdout: '__DSH_FSENTRY__LINK\n' }
        if (k.follow === 'directory') return { ok: true, stdout: '__DSH_FSENTRY__DIR\n' }
        if (k.follow === 'file') return { ok: true, stdout: '__DSH_FSENTRY__FILE:' + k.size + ' ' + k.mtime + '\n' }
        return { ok: true, stdout: '__DSH_FSENTRY__ABSENT\n' }
      }
      if (k.kind === 'directory') return { ok: true, stdout: '__DSH_FSENTRY__DIR\n' }
      if (k.kind === 'file') return { ok: true, stdout: '__DSH_FSENTRY__FILE:' + k.size + ' ' + k.mtime + '\n' }
      return { ok: true, stdout: '__DSH_FSENTRY__OTHER\n' }
    }
    if (cmd.includes('tail -c +')) {
      const target = pathOf(cmd)
      const f = files.get(target)
      if (!f) return { ok: true, stdout: M + 'ERR:no such file or directory\n' }
      const offset = parseInt((/-gt (\d+) \] 2>\/dev\/null/.exec(cmd) || [])[1] || '0', 10)
      const length = parseInt((/head -c (\d+) \| base64/.exec(cmd) || [])[1] || '0', 10)
      const slice = offset >= f.buf.length ? Buffer.alloc(0) : f.buf.subarray(offset, offset + length)
      return { ok: true, stdout: M + f.buf.length + ':' + f.mtime + '\n' + (slice.length ? slice.toString('base64') : '') }
    }
    return { ok: true, stdout: '' }
  }
  // reader.list 的依赖：与生产一样由 remoteListDir 承担列举语义（这里直接查表，避免再模拟 find 帧）
  const listDir = async (p, profile, remotePath) => {
    if (remotePath === '~/proj/boom') return { ok: false, error: 'ssh: connection lost' }
    if (remotePath === '~/proj/linkdir') remotePath = '~/proj/benchmarks'   // 远端 cd 跟随链接
    const list = listings.get(remotePath)
    if (!list) return { ok: false, error: 'cannot cd' }
    return { ok: true, entries: list.slice() }
  }
  return { runner, calls, files, big, uni, listings, listDir }
}

function makeOrigFs() {
  const calls = []
  const localTarget = (p) => ({ local: true, path: p })
  const fs = {
    async resolve(path, opts) { calls.push(['resolve', path]); return localTarget(path) },
    processPath(target) { calls.push(['processPath']); return target && target.local ? target.path : String(target) },
    async stat(target) { calls.push(['stat']); return { version: 'local:stat', type: 'file', size: 7 } },
    async lstat(path) { calls.push(['lstat', path]); return { version: 'local:lstat', type: 'file', size: 7 } },
    async listDir(target) { calls.push(['listDir']); return [{ name: 'local.txt', type: 'file', target: localTarget('/x/local.txt'), size: 1 }] },
    async streamText(target) { calls.push(['streamText']); return (async function* () { yield 'LOCAL' })() },
    async readBytes(target) { calls.push(['readBytes']); return new Uint8Array([1, 2, 3]) },
    async readByteRange(target, range) { calls.push(['readByteRange', range]); return new Uint8Array([9]) },
  }
  return { fs, calls, localTarget }
}

class FakeWorkspaceFiles {
  constructor(ctxFs) {
    this.ctx = { fs: ctxFs }
    this.config = {
      maxBytes: 2 * 1024 * 1024, maxFileBytes: 32 * 1024 * 1024, maxLines: 5000, maxEntries: 2000,
      search: { maxResults: 512, maxEntries: 100000, graceMs: 3000, timeoutMs: 30000, stderrMaxBytes: 65536 },
    }
    this.hosts = []
    this.searchCalls = []
  }
  async withHostAccess(host, run) {
    this.hosts.push(host && host.kind)
    if (host && host.kind === 'local') return run({ fs: this.ctx.fs })
    return 'EXEC-HOST'
  }
  async search(scope, location, request, signal) {
    this.searchCalls.push({ scope, location, request })
    return { original: true }
  }
}

function setup(extraHooks) {
  const remote = makeRemote()
  const orig = makeOrigFs()
  const wf = new FakeWorkspaceFiles(orig.fs)
  const reader = api.makeMirrorFsReader({ runner: remote.runner, resolveMirror: MIRROR, listDir: remote.listDir })
  const searchCalls = []
  const state = { reply: { ok: true, entries: [], truncated: false, error: '' } }
  const hooks = Object.assign({
    reader,
    origFs: orig.fs,
    resolveMirror: MIRROR,
    search: async (profile, remotePath, query) => { searchCalls.push({ profile, remotePath, query }); return state.reply },
  }, extraHooks || {})
  const restore = api.installWorkspaceFilesBridge(wf, hooks)
  return { wf, restore, remote, orig, reader, searchCalls, state }
}

const SCOPE = { sessionId: 's1', roots: [{ host: { kind: 'local' }, rootDir: W1_ROOT }] }
const REMOTE_VERSION = (kind, size, mtime) => 'remote:' + kind + ':' + (size === undefined ? '' : size) + ':' + (mtime === undefined ? '' : mtime)

// C1 · 安装与 withHostAccess
{
  const env = setup()
  check(typeof env.restore === 'function', 'C1a 安装返回恢复函数')
  check(Object.prototype.hasOwnProperty.call(env.wf, 'withHostAccess') && Object.prototype.hasOwnProperty.call(env.wf, 'search'),
    'C1b 包装为服务实例自身属性（Cordis 的 Reflect.get 能读到，网关动态查找才看得到补丁）')
  const exec = await env.wf.withHostAccess({ kind: 'exec-host', id: 'h1' }, async () => 'LOCAL-RUN')
  check(exec === 'EXEC-HOST' && env.wf.hosts.length === 1 && env.wf.hosts[0] === 'exec-host', 'C1c exec-host 原样委托原实现')
  let seen = null
  await env.wf.withHostAccess({ kind: 'local' }, async (access) => { seen = access })
  check(seen && seen.fs && seen.fs !== env.orig.fs, 'C1d 本地 host 交给上游的是远端视图 fs（不是原生 ctx.fs）')
  check(env.wf.hosts.length === 1, 'C1e 本地 host 由补丁直接喂 view（不再调原 withHostAccess）')

  // 恢复
  env.restore()
  check(!Object.prototype.hasOwnProperty.call(env.wf, 'withHostAccess') && !Object.prototype.hasOwnProperty.call(env.wf, 'search'),
    'C1f 恢复后去掉自有的两个属性（原型方法重新可见）')
  let seen2 = null
  await env.wf.withHostAccess({ kind: 'local' }, async (access) => { seen2 = access })
  check(seen2.fs === env.orig.fs, 'C1g 恢复后本地 host 回到原生 ctx.fs')
  const r = await env.wf.search(SCOPE, { path: W1_ROOT }, { query: 'x' }, undefined)
  check(r && r.original === true, 'C1h 恢复后 search 回到原实现')
  env.restore()
  check(true, 'C1i 重复恢复不抛错')
  const bad = api.installWorkspaceFilesBridge({}, { reader: env.reader, origFs: env.orig.fs, resolveMirror: MIRROR })
  check(bad === null, 'C1j 不是可包装的服务 → 返回 null（插件照常工作）')
}

// C2 · view.resolve / processPath
{
  const env = setup()
  let view = null
  await env.wf.withHostAccess({ kind: 'local' }, async (a) => { view = a.fs })
  const rootT = await view.resolve(W1_ROOT)
  check(rootT && rootT.displayPath === W1_ROOT && rootT.targetKey === 'remote-ssh:' + W1_ROOT, 'C2a 镜像根 → 合成远端 target')
  check(!env.orig.calls.some((c) => c[0] === 'resolve'), 'C2b 镜像路径不在本地 resolve（不碰本地镜像）')
  const subT = await view.resolve(P1('benchmarks'), { cwd: '/whatever' })
  check(subT.displayPath === P1('benchmarks'), 'C2c 镜像子路径 → 合成远端 target')
  const localT = await view.resolve(PL('a.txt'))
  check(localT && localT.local === true && localT.path === PL('a.txt'), 'C2d 非镜像路径 → 委托原生 resolve')
  check(env.orig.calls.filter((c) => c[0] === 'resolve').length === 1, 'C2e 只有本地路径调用了原生 resolve')
  check(view.processPath(rootT) === W1_ROOT, 'C2f processPath(合成 target) = 规范镜像路径')
  check(view.processPath(localT) === PL('a.txt'), 'C2g processPath(本地 target) 委托原生')
}

// C3 · lstat / stat（含符号链接跟随与错误）
{
  const env = setup()
  let view = null
  await env.wf.withHostAccess({ kind: 'local' }, async (a) => { view = a.fs })
  const root = await view.lstat(W1_ROOT)
  check(root && root.type === 'directory' && root.version === REMOTE_VERSION('directory'), 'C3a 镜像根 lstat → directory + remote version')
  const hello = await view.lstat(P1('hello.txt'))
  check(hello && hello.type === 'file' && hello.size === 12 && hello.version === REMOTE_VERSION('file', 12, 100), 'C3b 常规文件 lstat：size + remote:file:size:mtime')
  const missing = await view.lstat(P1('missing.txt'))
  check(missing === undefined, 'C3c 远端也没有 → undefined（上游据此抛 workspace-file/not-found，不伪造存在）')
  const link = await view.lstat(P1('linkfile'))
  check(link && link.type === 'symlink', 'C3d lstat 报 symlink（上游 locateFile 据此拒绝读链接本体）')
  const linkStat = await view.stat(await view.resolve(P1('linkfile')))
  check(linkStat && linkStat.type === 'file' && linkStat.size === 12, 'C3e stat 跟随链接 → 目标类型 file + size')
  const linkDirStat = await view.stat(await view.resolve(P1('linkdir')))
  check(linkDirStat && linkDirStat.type === 'directory', 'C3f stat(链接目录) → directory（上游 list 的类型核对放行）')
  const brokenL = await view.lstat(P1('broken'))
  const brokenS = await view.stat(await view.resolve(P1('broken')))
  check(brokenL && brokenL.type === 'symlink' && brokenS === undefined, 'C3g 坏链接：lstat=symlink，stat=undefined')
  let err = null
  try { await view.lstat(P1('ioerr')) } catch (e) { err = e }
  check(err && err.code === 'FS_IO_ERROR' && /Permission denied/.test(err.message), 'C3h 远端探测报错 → 抛 FS_IO_ERROR（带上远端原文）')
  // 本地路径委托
  const local = await view.lstat(PL('a.txt'))
  check(local && local.version === 'local:lstat' && env.orig.calls.some((c) => c[0] === 'lstat'), 'C3i 本地路径 lstat → 委托原生')
}

// C4 · listDir
{
  const env = setup()
  let view = null
  await env.wf.withHostAccess({ kind: 'local' }, async (a) => { view = a.fs })
  const t = await view.resolve(W1_ROOT)
  const entries = await view.listDir(t)
  check(entries.length === 6, 'C4a 列出远端 6 个条目')
  const bench = entries.find((e) => e.name === 'benchmarks')
  check(bench && bench.type === 'directory' && bench.target && bench.target.displayPath === P1('benchmarks'), 'C4b 目录条目的 target 是合成远端 target')
  const hello = entries.find((e) => e.name === 'hello.txt')
  check(hello && hello.type === 'file' && hello.size === 12 && hello.version === 'remote:file:12', 'C4c 文件条目带 size / version')
  check(entries[0].name === 'benchmarks', 'C4d 目录在前（沿用 remoteListDir 的稳定序）')
  const sub = await view.listDir(await view.resolve(P1('benchmarks')))
  check(sub.length === 1 && sub[0].name === 'run.py' && sub[0].target.displayPath === P1('benchmarks', 'run.py'), 'C4e 子目录列举（深层合成路径正确）')
  let err = null
  try { await view.listDir(await view.resolve(P1('boom'))) } catch (e) { err = e }
  check(err && err.code === 'FS_IO_ERROR' && /connection lost/.test(err.message), 'C4f 远端列举失败 → 抛 FS_IO_ERROR（不静默返回空）')
  const local = await view.listDir(env.orig.localTarget(LOCAL_PROJ))
  check(local.length === 1 && local[0].name === 'local.txt', 'C4g 本地目录 → 委托原生 listDir')
}

// C5 · streamText（惰性分块 / 跨块解码 / 缺失）
{
  const env = setup()
  let view = null
  await env.wf.withHostAccess({ kind: 'local' }, async (a) => { view = a.fs })
  const collect = async (t) => { const out = []; for await (const c of await view.streamText(t)) out.push(c); return out.join('') }
  const hello = await collect(await view.resolve(P1('hello.txt')))
  check(hello === 'line1\nline2\n', 'C5a 文本整读')
  const uni = await collect(await view.resolve(P1('uni.txt')))
  const expectUni = 'a'.repeat(256 * 1024 - 1) + '中尾巴\n'
  check(uni === expectUni,
    'C5b 跨 256 KiB 块边界的三字节 UTF-8 字符解码正确（streaming TextDecoder）')
  const callsBefore = env.remote.calls.length
  const missingStream = await view.streamText(await view.resolve(P1('missing.txt')))
  let err = null
  try { for await (const _ of missingStream) { /* noop */ } } catch (e) { err = e }
  if (!(err && err.code === 'FS_NOT_FOUND')) console.log('DBG c5c', err && err.code, err && err.message); check(err && err.code === 'FS_NOT_FOUND', 'C5c 缺失文件 → 首次迭代抛 FS_NOT_FOUND')
  // 惰性：只取第一块就 return，不触发第二块读取
  const before = env.remote.calls.length
  const gen = await view.streamText(await view.resolve(P1('uni.txt')))
  const first = await gen.next()
  await gen.return()
  const after = env.remote.calls.length
  check(!first.done && first.value.length > 0 && after - before === 1, 'C5d 消费方提前 return → 只发了 1 次分块读（大文件不再整读）')
  const local = await view.streamText(env.orig.localTarget(PL('a.txt')))
  const chunks = []
  for await (const c of local) chunks.push(c)
  check(chunks.join('') === 'LOCAL', 'C5e 本地文件 → 委托原生 streamText')
}

// C6 · readBytes / readByteRange（整读 / 分块 / 上限 / 窗口）
{
  const env = setup()
  let view = null
  await env.wf.withHostAccess({ kind: 'local' }, async (a) => { view = a.fs })
  const hello = await view.readBytes(await view.resolve(P1('hello.txt')), undefined, 32 * 1024 * 1024)
  check(Buffer.from(hello).toString('utf8') === 'line1\nline2\n', 'C6a 小文件整读')
  const big = await view.readBytes(await view.resolve(P1('big.bin')), undefined, 32 * 1024 * 1024)
  check(big.length === env.remote.big.length && Buffer.from(big).equals(env.remote.big), 'C6b >2 MiB 文件分块拼接（跨多次 readRange）')
  let err = null
  try { await view.readBytes(await view.resolve(P1('big.bin')), undefined, 1024) } catch (e) { err = e }
  check(err && err.code === 'FS_TOO_LARGE' && /limit 1024/.test(err.message), 'C6c 超过上限 → FS_TOO_LARGE（上游映射 workspace-file/too-large）')
  const win = await view.readByteRange(await view.resolve(P1('hello.txt')), { offset: 6, length: 5 })
  check(Buffer.from(win).toString('utf8') === 'line2', 'C6d readByteRange 窗口精确')
  const eof = await view.readByteRange(await view.resolve(P1('hello.txt')), { offset: 999, length: 5 })
  check(eof.length === 0, 'C6e 越过 EOF → 空数组')
  const local = await view.readBytes(env.orig.localTarget('/x'), undefined, 100)
  check(local instanceof Uint8Array && local.length === 3, 'C6f 本地文件 → 委托原生 readBytes')
  const localRange = await view.readByteRange(env.orig.localTarget('/x'), { offset: 0, length: 1 })
  check(localRange.length === 1 && localRange[0] === 9, 'C6g 本地文件 → 委托原生 readByteRange')
}

// C7 · 本地工作区零回归（resolveMirror 恒 null）
{
  const orig = makeOrigFs()
  const wf = new FakeWorkspaceFiles(orig.fs)
  const remote = makeRemote()
  const reader = api.makeMirrorFsReader({ runner: remote.runner, resolveMirror: () => null })
  const restore = api.installWorkspaceFilesBridge(wf, { reader, origFs: orig.fs, resolveMirror: () => null })
  check(typeof restore === 'function', 'C7a 安装成功')
  let view = null
  await wf.withHostAccess({ kind: 'local' }, async (a) => { view = a.fs })
  const before = remote.calls.length
  const t = await view.resolve(PL('a.txt'))
  await view.stat(t)
  await view.lstat(PL('a.txt'))
  await view.listDir(t)
  const chunks = []
  for await (const c of await view.streamText(t)) chunks.push(c)
  await view.readBytes(t, undefined, 10)
  await view.readByteRange(t, { offset: 0, length: 1 })
  check(remote.calls.length === before, 'C7b 没有任何远端命令（不是远程工作区绝不碰远端）')
  const kinds = orig.calls.map((c) => c[0])
  for (const k of ['resolve', 'stat', 'lstat', 'listDir', 'streamText', 'readBytes', 'readByteRange']) {
    check(kinds.includes(k), 'C7c 委托原生 ' + k)
  }
  check(chunks.join('') === 'LOCAL', 'C7d 流式内容来自本地')
  restore()
}

// C8 · 上游形状（模拟 WorkspaceFiles 的 list / locateFile / cutPage / referencePath 流程）
{
  const env = setup()
  const relFor = (rootDir, targetPath) => {
    const paths = rootDir.startsWith('/') ? posix : win32
    return paths.relative(rootDir, targetPath).split(paths.sep).join('/')
  }
  const directoryEntry = (c) => ({ name: c.name, type: c.type, ...(c.size === undefined ? {} : { size: c.size }) })
  async function upstreamList(locationPath) {
    return env.wf.withHostAccess({ kind: 'local' }, async (access) => {
      const fs = access.fs
      const target = await fs.resolve(locationPath, { signal: undefined })
      const rootT = await fs.resolve(SCOPE.roots[0].rootDir, { signal: undefined })
      const workspacePath = relFor(fs.processPath(rootT), fs.processPath(target))
      const entry = await fs.lstat(locationPath, undefined, undefined)
      if (entry === undefined) { const e = new Error('no entry'); e.code = 'workspace-file/not-found'; throw e }
      if (entry.type !== 'directory' && entry.type !== 'symlink') { const e = new Error('not directory'); e.code = 'workspace-file/not-directory'; throw e }
      if (entry.type === 'symlink') { const info = await fs.stat(target, undefined); if (!info || info.type !== 'directory') { const e = new Error('not directory'); e.code = 'workspace-file/not-directory'; throw e } }
      const children = await fs.listDir(target, undefined)
      return { path: workspacePath, entries: children.slice(0, env.wf.config.maxEntries).map(directoryEntry), truncated: children.length > env.wf.config.maxEntries }
    })
  }
  async function upstreamRead(locationPath) {
    const r = await env.wf.withHostAccess({ kind: 'local' }, async (access) => {
      const fs = access.fs
      const entry = await fs.lstat(locationPath, undefined, undefined)
      if (entry === undefined) { const e = new Error('no entry'); e.code = 'workspace-file/not-found'; throw e }
      if (entry.type !== 'file') { const e = new Error('not regular'); e.code = 'workspace-file/not-regular-file'; throw e }
      const target = await fs.resolve(locationPath, { signal: undefined })
      const info = await fs.stat(target, undefined)
      if (!info || info.type !== 'file') { const e = new Error('not regular'); e.code = 'workspace-file/not-regular-file'; throw e }
      let text = ''
      for await (const c of await fs.streamText(target, undefined)) text += c
      return { absolutePath: fs.processPath(target), version: info.version, bytes: info.size, offset: 1, text, lines: text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0), eof: true }
    })
    return r
  }
  const listRoot = await upstreamList(W1_ROOT)
  check(listRoot.path === '' && listRoot.entries.length === 6 && listRoot.truncated === false, 'C8a 列镜像根：workspacePath=""、远端条目、truncated:false')
  check(listRoot.entries.some((e) => e.name === 'benchmarks' && e.type === 'directory') && !listRoot.entries.some((e) => e.name === 'README.md'),
    'C8b 列表来自远端（不再只有本地镜像的占位 README.md）')
  const listSub = await upstreamList(P1('benchmarks'))
  check(listSub.path === 'benchmarks' && listSub.entries.length === 1 && listSub.entries[0].name === 'run.py', 'C8c 子目录：workspacePath="benchmarks"')
  const listLinkDir = await upstreamList(P1('linkdir'))
  check(listLinkDir.entries.length === 1 && listLinkDir.entries[0].name === 'run.py', 'C8d 链接目录：lstat symlink → stat 核对 directory → 列目标内容')
  let listErr = null
  try { await upstreamList(P1('nope')) } catch (e) { listErr = e }
  check(listErr && listErr.code === 'workspace-file/not-found', 'C8e 不存在的目录 → workspace-file/not-found（远端也没有，不伪造）')
  const linked = await upstreamRead(P1('hello.txt'))
  check(linked.absolutePath === P1('hello.txt') && linked.version === REMOTE_VERSION('file', 12, 100) && linked.bytes === 12,
    'C8f 读文本：absolutePath=规范镜像路径、version=remote:…、bytes=远端 size')
  check(linked.text === 'line1\nline2\n' && linked.lines === 2, 'C8g 读文本：内容来自远端')
  let readErr = null
  try { await upstreamRead(P1('linkfile')) } catch (e) { readErr = e }
  check(readErr && readErr.code === 'workspace-file/not-regular-file', 'C8h 符号链接文件本体不可读（与上游本地语义一致）')
}

// C9 · search 拦截
{
  const env = setup()
  env.state.reply = {
    ok: true,
    entries: [
      { path: 'benchmarks/run.py', type: 'file' },
      { path: 'benchmarks', type: 'directory' },
      { path: '.hidden/x', type: 'file' },
      { path: 'docs/a.md', type: 'file' },
      { path: 'benchmarks/run.pyc', type: 'file' },
      { path: 'skip/me.txt', type: 'file' },
    ],
    truncated: false,
    error: '',
  }
  const request = { query: '  run  ', excludedPaths: ['skip', 'docs/a.md'], includeHidden: false, respectGitignore: true }
  const ans = await env.wf.search(SCOPE, { path: W1_ROOT }, request, undefined)
  check(ans.matches.length === 3 && ans.matches[0].path === 'benchmarks' && ans.matches[0].type === 'directory',
    'C9a 注入祖先目录在前（depth 优先），命中类型保留')
  check(JSON.stringify(ans.matches) === JSON.stringify([
    { path: 'benchmarks', type: 'directory' },
    { path: 'benchmarks/run.py', type: 'file' },
    { path: 'benchmarks/run.pyc', type: 'file' },
  ]), 'C9b 过滤隐藏（includeHidden:false）与 excludedPaths（名字任意深度 / 含 / 的精确相对路径），同深度按路径序')
  check(ans.truncated === false && ans.incomplete === false, 'C9c 截断标志')
  check(env.searchCalls.length === 1 && env.searchCalls[0].remotePath === '~/proj' && env.searchCalls[0].query === 'run'
    && env.searchCalls[0].profile && env.searchCalls[0].profile.id === 'p1', 'C9d 搜索打到远端工作区根，query 已 trim')
  check(env.wf.searchCalls.length === 0, 'C9e 原实现在远程镜像路径上未被调用')

  // includeHidden:true + 无排除 → 隐藏条目也回来
  const ans2 = await env.wf.search(SCOPE, { path: W1_ROOT }, { query: 'x', excludedPaths: [], includeHidden: true, respectGitignore: false }, undefined)
  check(ans2.matches.some((m) => m.path === '.hidden/x') && ans2.matches.some((m) => m.path === 'skip/me.txt'), 'C9f includeHidden / 无排除时全部保留')
  check(ans2.matches.some((m) => m.path === '.hidden' && m.type === 'directory'), 'C9g 隐藏目录祖先也被推断')

  // 子目录 location → remotePath 指向子目录
  await env.wf.search(SCOPE, { path: P1('benchmarks') }, { query: 'run', excludedPaths: [], includeHidden: false, respectGitignore: true }, undefined)
  check(env.searchCalls[env.searchCalls.length - 1].remotePath === '~/proj/benchmarks', 'C9h 子目录搜索：remotePath 对应子目录')

  // maxResults 封顶
  env.wf.config.search.maxResults = 2
  const capped = await env.wf.search(SCOPE, { path: W1_ROOT }, { query: 'run', excludedPaths: [], includeHidden: false, respectGitignore: true }, undefined)
  check(capped.matches.length === 2 && capped.truncated === true && capped.incomplete === true, 'C9i 超过 maxResults → 截断 + incomplete')
  env.wf.config.search.maxResults = 512

  // 非镜像 / 未授权 / exec-host / 空查询 / 失败
  const localAns = await env.wf.search(SCOPE, { path: LOCAL_PROJ }, request, undefined)
  check(localAns && localAns.original === true && env.wf.searchCalls.length === 1, 'C9j 本地路径 → 原 search 实现')
  const otherRoot = { sessionId: 's2', roots: [{ host: { kind: 'local' }, rootDir: resolvePath('/mirror/w2') }] }
  const unauth = await env.wf.search(otherRoot, { path: W1_ROOT }, request, undefined)
  check(unauth && unauth.original === true && env.wf.searchCalls.length === 2, 'C9k 不在本会话授权根下 → 不拦截，交回原实现（由它报 outside-workspace）')
  const execAns = await env.wf.search(SCOPE, { path: W1_ROOT, hostId: 'h1' }, request, undefined)
  check(execAns && execAns.original === true && env.wf.searchCalls.length === 3, 'C9l exec-host（带 hostId）→ 不拦截')
  let blankErr = null
  try { await env.wf.search(SCOPE, { path: W1_ROOT }, { query: '   ', excludedPaths: [], includeHidden: false, respectGitignore: true }, undefined) } catch (e) { blankErr = e }
  check(blankErr && blankErr.isDSHRemoteError === true && blankErr.code === 'gateway/bad-request', 'C9m 空查询 → 结构型 RemoteError gateway/bad-request（与上游一致）')
  let nfErr = null
  try { await env.wf.search(SCOPE, { path: P1('nope') }, request, undefined) } catch (e) { nfErr = e }
  check(nfErr && nfErr.isDSHRemoteError === true && nfErr.code === 'workspace-file/not-found' && nfErr.details.path === P1('nope'),
    'C9n 搜索不存在的远端目录 → workspace-file/not-found（details.path 带原路径）')
  let ndErr = null
  try { await env.wf.search(SCOPE, { path: P1('hello.txt') }, request, undefined) } catch (e) { ndErr = e }
  check(ndErr && ndErr.code === 'workspace-file/not-directory' && ndErr.details.kind === 'file', 'C9o 搜索文件 → workspace-file/not-directory')
  env.state.reply = { ok: false, entries: [], truncated: false, error: 'find: broken' }
  let failErr = null
  try { await env.wf.search(SCOPE, { path: W1_ROOT }, request, undefined) } catch (e) { failErr = e }
  check(failErr && failErr.isDSHRemoteError === true && failErr.code === 'workspace-file/search-failed' && /broken/.test(failErr.message),
    'C9p 远端搜索失败 → workspace-file/search-failed')

  // 带 abort 的 signal
  const ac = new AbortController()
  ac.abort(new Error('cancelled'))
  let abortErr = null
  try { await env.wf.search(SCOPE, { path: W1_ROOT }, request, ac.signal) } catch (e) { abortErr = e }
  check(!!abortErr, 'C9q 已取消的 signal → 抛错（上游同样先 throwIfAborted）')
}

// C10 · 既有自有属性 / 原型属性恢复语义
{
  const orig = makeOrigFs()
  const wf = new FakeWorkspaceFiles(orig.fs)
  const ownWith = wf.withHostAccess.bind(wf)
  wf.withHostAccess = ownWith
  const ownSearch = async function () { return { own: true } }
  wf.search = ownSearch
  const remote = makeRemote()
  const reader = api.makeMirrorFsReader({ runner: remote.runner, resolveMirror: MIRROR })
  const restore = api.installWorkspaceFilesBridge(wf, { reader, origFs: orig.fs, resolveMirror: MIRROR, search: async () => ({ ok: true, entries: [], truncated: false, error: '' }) })
  check(typeof restore === 'function' && Object.prototype.hasOwnProperty.call(wf, 'withHostAccess') && wf.search !== ownSearch, 'C10a 原本就是自有属性也能安装')
  restore()
  if (!(wf.withHostAccess === ownWith && wf.search === ownSearch)) console.log('DBG c10b', wf.withHostAccess === ownWith, wf.search === ownSearch, Object.keys(wf)); check(wf.withHostAccess === ownWith && wf.search === ownSearch, 'C10b 恢复后还原原本的自有属性（不是一删了之）')
}

// ---------------------------------------------------------------------------
console.log('D · 接线与静态断言')
{
  check(/sctx\.inject\(\["workspaceFiles"\]/.test(src), 'D1 workspaceFiles 用软注入（DSH 0.1–0.3 无此服务时回调不触发）')
  check(/installWorkspaceFilesBridge\(wf, \{/.test(src), 'D2 安装点调用 installWorkspaceFilesBridge')
  const call = src.slice(src.indexOf('installWorkspaceFilesBridge(wf, {'), src.indexOf('log: ctx.logger', src.indexOf('installWorkspaceFilesBridge(wf, {')))
  check(/reader: fsReader/.test(call) && /origFs: svc/.test(call) && /resolveMirror: resolveRemoteMirror/.test(call) && /remoteTypedSearch\(runPooled, profile, remotePath, query\)/.test(call),
    'D3 接线传入 reader / origFs / resolveRemoteMirror / remoteTypedSearch')
  check(/if \(restoreWorkspaceFiles\) \{ try \{ restoreWorkspaceFiles\(\); \}/.test(src), 'D4 清理时恢复 workspaceFiles 包装')
  check(/workspaceFiles 服务不可包装/.test(src), 'D5 不可包装时留一条 warn（可诊断）')
  const rrm = grab('function resolveRemoteMirror')
  check(/remoteWorkspaceForPath\(abs\)/.test(rrm) && /isUnderMirrorBase\(abs\)/.test(rrm) && /findMirrorRoot\(abs\)/.test(rrm)
    && /localToRemote\(abs, hit\.root, hit\.info\.remotePath\)/.test(rrm),
    'D6 resolveRemoteMirror：settings 登记优先 + .remote-ssh.json 兜底 + 复用 localToRemote（不另造映射）')
  check(/const selfInfo = readInfoAt\(self\);/.test(grab('function findMirrorRoot')), 'D7 findMirrorRoot 认镜像根自身（2.4.70）')
  const bridge = grab('function installWorkspaceFilesBridge')
  for (const m of ['resolve', 'processPath', 'stat', 'lstat', 'streamText', 'readBytes', 'readByteRange', 'listDir']) {
    check(new RegExp(m + '\\(target|' + m + '\\(path|' + m + '\\(target, range').test(bridge), 'D8 viewFs 覆盖 workspaceFiles 用到的 ' + m)
  }
  check(/isDSHRemoteError = true/.test(bridge) && /e\.name = "RemoteError"/.test(bridge), 'D9 错误用结构型 RemoteError（isDSHRemoteError + code），不 import 协议包')
  check(!/webServer\.register\([^)]*workspaceFiles/i.test(src), 'D10 没有新增 HTTP 路由（workspaceFiles 是进程内服务）')
  check(/name: "withHostAccess"/.test('name: "withHostAccess"') && /raw\.withHostAccess = patchedWithHostAccess/.test(bridge), 'D11 包在 withHostAccess 上（list/stat/read/readBytes 全经它取数）')
  check(/raw\.search = patchedSearch/.test(bridge), 'D12 search 单独包装（本地 rg 搜不到远端）')
  check(!/changes\s*=/.test(bridge), 'D13 不包 changes（走 ctx.fs 读桥即可）')
}

// ---------------------------------------------------------------------------
console.log('E · 远程带类型搜索（remoteTypedSearch / typed remoteGlob）')
{
  const code = [
    pick(/const MAX_BYTES = [^;]+;/),
    pick(/const REF_EXCLUDED_DIRS = new Set\(\[[\s\S]*?\]\);/),
    pick(/const REMOTE_SEARCH_SKIP_DIRS = new Set\(\[[\s\S]*?\]\);/),
    pick(/const REF_SEARCH_MAX_MATCHES = \d+;/),
    pick(/const REF_SEARCH_SHALLOW_DEPTH = \d+;/),
    pick(/const REF_SEARCH_SHALLOW_BUDGET_SEC = \d+;/),
    pick(/const REF_SEARCH_DEEP_DEPTH = \d+;/),
    pick(/const REF_SEARCH_DEEP_BUDGET_SEC = \d+;/),
    pick(/const REF_SEARCH_TIMEOUT_MS = \d+;/),
    pick(/const REF_SEARCH_TTL_MS = \d+;/),
    'const remoteSearchCache = new Map();',
    'const remoteSearchInflight = new Map();',
    pick(/const typedSearchCache = new Map\(\);/),
    pick(/const typedSearchInflight = new Map\(\);/),
    grab('function shellQuote'),
    grab('function shellQuotePath'),
    grab('function parseTypedGlobLines'),
    grab('async function remoteGlob'),
    grab('function escapeNameGlob'),
    grab('function profileKey'),
    WIN_BLOCK,
    grab('function cacheEpoch'),
    grab('function bumpCacheEpoch'),
    pick(/const cacheEpochs = new Map\(\);/),
    grab('async function remoteTypedSearch'),
  ].join('\n')
  const t = new Function(code + '\nreturn { remoteGlob, remoteTypedSearch, parseTypedGlobLines, escapeNameGlob, typedSearchCache, typedSearchInflight, bumpCacheEpoch, profileKey, REF_SEARCH_MAX_MATCHES };')()
  const ROOT = '~/proj'
  const PROFILE = { id: 'p1', host: 'h', user: 'u' }

  const esc = t.escapeNameGlob
  check(esc('a*b?c[d]', false) === 'a\\*b\\?c\\[d\\]' && esc('x\\y', false) === 'x\\\\y', 'E1 POSIX：find 元字符按字面子串转义')
  check(esc('a*b?c[d]', true) === 'a`*b`?c`[d`]' && esc('x`y', true) === 'x``y', 'E2 Windows：PowerShell -like 用反引号转义')
  const parsed = t.parseTypedGlobLines(['d\tbenchmarks', 'f\tbenchmarks/run.py', 'l\tlink', 'garbage', '\tf\tno', 'f\t', ''])
  check(JSON.stringify(parsed) === JSON.stringify([
    { path: 'benchmarks', type: 'directory' },
    { path: 'benchmarks/run.py', type: 'file' },
    { path: 'link', type: 'other' },
  ]), 'E3 帧解析：d/f/l → directory/file/other，噪音行忽略')

  const cmds = []
  const mk = (results) => { let i = 0; return async (p, cmd) => { cmds.push(cmd); return results[Math.min(i++, results.length - 1)] } }

  // 浅层命中 → 立即返回（不等深挖）
  t.typedSearchCache.clear()
  const s1 = mk([
    { ok: true, stdout: 'd\tbenchmarks\nf\tbenchmarks/run.py\n' },
    { ok: true, stdout: 'f\td/e/f/run.py\n' },
  ])
  const r1 = await t.remoteTypedSearch(s1, PROFILE, ROOT, 'run')
  check(r1.ok && r1.entries.length === 2 && r1.entries[0].path === 'benchmarks' && r1.entries[0].type === 'directory' && r1.entries[1].type === 'file',
    'E4 浅层命中带类型返回')
  check(r1.truncated === false && r1.error === '', 'E5 未截断')
  check(cmds[0].includes("-printf '%y\\t%P\\n'") && cmds[0].includes("-name '*run*'"), 'E6 typed 命令：%y\\t%P 帧 + *q* 模式')
  check(cmds[0].includes(`-maxdepth ${api.REF_SHALLOW || 3}`) || /-maxdepth 3 /.test(cmds[0]), 'E7 仍受浅层深度约束')
  await new Promise((res) => setTimeout(res, 5))
  const r1again = await t.remoteTypedSearch(s1, PROFILE, ROOT, 'run')
  check(r1again.entries.length === 3, 'E8 后台预热深挖结果写回缓存（同 query 再查合并）')
  const nCmds = cmds.length
  await t.remoteTypedSearch(s1, PROFILE, ROOT, 'run')
  check(cmds.length === nCmds, 'E9 TTL 内直接命中缓存（0 往返）')

  // 浅层零命中 → 同步深挖
  t.typedSearchCache.clear()
  const s2 = mk([{ ok: true, stdout: '' }, { ok: true, stdout: 'f\tdeep/x.txt\n' }])
  const r2 = await t.remoteTypedSearch(s2, PROFILE, ROOT, 'x')
  check(r2.ok && r2.entries.length === 1 && r2.entries[0].path === 'deep/x.txt', 'E10 浅层零命中 → 同步等深挖')
  check(cmds.filter((c) => c.includes("-maxdepth 8 ")).length >= 1, 'E11 深挖趟 maxdepth 8')

  // 查询字面转义进命令
  cmds.length = 0
  t.typedSearchCache.clear()
  await t.remoteTypedSearch(mk([{ ok: true, stdout: '' }, { ok: true, stdout: '' }]), PROFILE, ROOT, 'a*b')
  check(cmds[0].includes("-name '*a\\*b*'"), 'E12 查询里的 * 被转义成字面量（*a\\*b*）')

  // 缓存随 epoch 失效
  t.typedSearchCache.clear()
  const s3 = mk([{ ok: true, stdout: 'f\ta.txt\n' }, { ok: true, stdout: 'f\ta.txt\n' }])
  await t.remoteTypedSearch(s3, PROFILE, ROOT, 'a')
  const before = cmds.length
  t.bumpCacheEpoch(PROFILE)
  await t.remoteTypedSearch(s3, PROFILE, ROOT, 'a')
  check(cmds.length > before, 'E13 缓存写/执行（bumpCacheEpoch）后失效重查')

  // 浅层失败且无结果 → ok:false
  t.typedSearchCache.clear()
  const s4 = mk([{ ok: false, error: 'ssh down' }, { ok: false, error: 'ssh down' }])
  const r4 = await t.remoteTypedSearch(s4, PROFILE, ROOT, 'z')
  check(r4.ok === false && /ssh down/.test(r4.error), 'E14 无法执行 → ok:false + error（上游映射 workspace-file/search-failed）')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
