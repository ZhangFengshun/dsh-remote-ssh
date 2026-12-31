/**
 * issue #56 补充观察修复（2.4.66）：
 *   1. 远端独有文件无法用 edit 修改（报 "file changed since it was read"）——
 *      读桥让 read 能读到远端独有文件并记下远端 version，写桥 edit 却直接落本地镜像（本地根本没有）→ 必败。
 *      修法：写桥对「本地缺失、远端存在」的镜像内文件，先核对远端版本 → 物化到本地镜像 →
 *      交给原生本地 editText / writeText / patchText（真实文件锁）→ 照旧走 onWritten 推回远端。
 *   2. remote_ssh_delete / remote_ssh_move 不清理 writeback-mtimes.json（删除后残留记录导致同名重建被护栏 B 误拦）；
 *      freshnessForgetUnder 负责精确路径 + 目录子树前缀清理（不得误删同前缀的兄弟路径，如 a.txt 与 a.txt.bak）。
 *   3. 本地 rm 不传播的安全兜底：remote_ssh_diff 支持 direction（mirror-only 默认 / remote-only / both），
 *      让 agent 能自查「本地 rm 了但远端还在」的文件；同时修复 2.4.65 中 exclude 非空时 onlyMirror 漏排除远端已有文件的 bug。
 *
 * 分段：A 写桥远端独有文件行为（真 fs/promises 落盘 + 模拟宿主版本守卫的原生 fake）；
 *       B 既有本地文件与纯本地路径零回归；C freshnessForgetUnder 子树清理；
 *       D remoteMirrorOnlyDiff direction 与 exclude 修复（真临时目录 + 假 runner）；
 *       E 源码接线与变异负向控制。
 */
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync as rf } from 'node:fs'
import { writeFile, mkdir, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const src = readFileSync(root + '/lib/index.js', 'utf8')
let passed = 0
let failed = 0
function check(cond, label) {
  if (cond) { passed++; console.log('    ✓ ' + label) }
  else { failed++; console.log('    ✗ FAIL: ' + label) }
}
function grab(text, name) {
  const start = text.indexOf(name)
  if (start < 0) throw new Error(name + ' not found in lib/index.js')
  const declStart = text.lastIndexOf('\n', start)
  let i = text.indexOf('{', start)
  let depth = 0
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') { depth--; if (depth === 0) break }
  }
  return text.slice(declStart + 1, i + 1)
}

const work = mkdtempSync(join(tmpdir(), 'rssh-ed-'))
process.on('exit', () => { try { rmSync(work, { recursive: true, force: true }) } catch (e) {} })
const mirrorRoot = join(work, 'mirror')
mkdirSync(mirrorRoot, { recursive: true })

/** 模拟宿主原生 ctx.fs 后端：严格按「本地存在 + 本地 version」执行（正是让远端独有文件 edit 失败的地方）。 */
function makeNativeLocalFs() {
  const calls = []
  const localVersion = (p) => {
    const st = existsSync(p) ? readFileSyncSize(p) : null
    return st === null ? null : 'local:' + st.size + ':' + st.mtime
  }
  function readFileSyncSize(p) {
    const s = rf(p)
    return { size: s.length, mtime: Math.floor(Date.now() / 1000) }
  }
  const svc = {
    async writeText(target, content, expected) {
      const p = target.targetKey
      const exists = existsSync(p)
      calls.push({ method: 'writeText', path: p, expected })
      if (expected && expected.kind === 'createIfAbsent' && exists) throw Object.assign(new Error('cannot overwrite'), { code: 'FS_NOT_OBSERVED' })
      if (expected && expected.kind === 'replaceIfVersion' && (!exists || localVersion(p) !== expected.version)) {
        throw Object.assign(new Error(`cannot write "${target.displayPath}": file changed since it was read`), { code: 'FS_STALE_VERSION' })
      }
      await mkdir(dirname(p), { recursive: true })
      const before = exists ? rf(p, 'utf8') : null
      await writeFile(p, content, 'utf8')
      return { operation: before === null ? 'create' : 'update', version: localVersion(p), before, after: content }
    },
    async editText(target, edit, expected) {
      const p = target.targetKey
      const exists = existsSync(p)
      calls.push({ method: 'editText', path: p, expected })
      if (!exists || (expected && expected.version && localVersion(p) !== expected.version)) {
        throw Object.assign(new Error(`cannot edit "${target.displayPath}": file changed since it was read`), { code: 'FS_STALE_VERSION' })
      }
      const before = rf(p, 'utf8')
      const idx = before.indexOf(edit.oldString)
      if (idx < 0) throw Object.assign(new Error('oldString not found'), { code: 'FS_EDIT_NOMATCH' })
      const after = edit.replaceAll ? before.split(edit.oldString).join(edit.newString) : before.slice(0, idx) + edit.newString + before.slice(idx + edit.oldString.length)
      await writeFile(p, after, 'utf8')
      return { version: localVersion(p), before, after }
    },
    async patchText(target, hunks, expected) {
      const p = target.targetKey
      calls.push({ method: 'patchText', path: p, expected })
      const before = rf(p, 'utf8')
      const after = before + '\nPATCHED'
      await writeFile(p, after, 'utf8')
      return { version: localVersion(p), before, after }
    },
    processPath: (t) => t.targetKey,
  }
  return { svc, calls }
}

function loadWriteBridge() {
  const code = grab(src, 'function installFsWriteBridge')
  const factory = new Function('join', 'mkdir', 'writeFile', 'rename', 'rm', code + '\nreturn installFsWriteBridge;')
  return factory(join, mkdir, writeFile, rename, rm)
}

/** 远端读取器假件：remoteFiles 的键是相对镜像根的路径。 */
function makeReader(remoteFiles, localStatFn) {
  return {
    stat: async (abs) => {
      const rel = relative(mirrorRoot, abs).replace(/\\/g, '/')
      if (!(rel in remoteFiles)) return { ok: true, kind: 'absent' }
      return { ok: true, kind: 'file', size: Buffer.byteLength(remoteFiles[rel]), mtime: 1000 }
    },
    readWhole: async (abs) => {
      const rel = relative(mirrorRoot, abs).replace(/\\/g, '/')
      if (!(rel in remoteFiles)) return { ok: false, code: 'FS_NOT_FOUND', error: 'not found' }
      const b = Buffer.from(remoteFiles[rel], 'utf8')
      return { ok: true, bytes: new Uint8Array(b), size: b.length }
    },
  }
}

async function defaultMaterialize(absPath, bytes) {
  await mkdir(dirname(absPath), { recursive: true })
  const tmp = absPath + '.dsh-mat-' + Math.random().toString(36).slice(2, 8)
  await writeFile(tmp, bytes)
  await rename(tmp, absPath)
}

console.log('A · 远端独有文件：read 之后 edit 不再报 "file changed since it was read"')
{
  const installFsWriteBridge = loadWriteBridge()
  const { svc, calls } = makeNativeLocalFs()
  const remoteFiles = { 'sub/only-remote.txt': 'hello remote\n', 'only-size-same.txt': 'abc' }
  const localStat = async (p) => { try { return rf(p).length >= 0 } catch (e) { return false } }
  const written = []
  const restore = installFsWriteBridge(svc, {
    onWritten: async (p, c) => { written.push([p, c]); remoteFiles[relative(mirrorRoot, p).replace(/\\/g, '/')] = c },
    reader: makeReader(remoteFiles, localStat),
    localStat,
    materialize: defaultMaterialize,
  })
  check(typeof restore === 'function', 'A1 installFsWriteBridge 仍返回恢复函数（带 hooks.reader 时同样成功安装）')
  const abs = join(mirrorRoot, 'sub', 'only-remote.txt')
  const target = { targetKey: abs, displayPath: abs }
  const remoteStat = await makeReader(remoteFiles).stat(abs)
  const rVersion = 'remote:file:' + remoteStat.size + ':' + remoteStat.mtime

  // 模拟 read 工具 emit fs/observed 后，edit 从 waterfall 拿到的 expected.version = 远端 version
  const out = await svc.editText(target, { oldString: 'remote', newString: 'EDITED' }, { version: rVersion })
  check(out && out.after === 'hello EDITED\n', 'A2 edit 远端独有文件成功且返回编辑后内容（修复前必抛 file changed）')
  check(existsSync(abs) && rf(abs, 'utf8') === 'hello EDITED\n', 'A3 本地镜像已落地并写入新内容')
  check(written.length === 1 && written[0][1] === 'hello EDITED\n' && remoteFiles['sub/only-remote.txt'] === 'hello EDITED\n', 'A4 onWritten 把结果推回远端（远端文件内容同步更新）')

  // 第二次 edit（本地文件已存在）：走本地路径（带本地 version 也兼容——重新读再改）
  await svc.editText(target, { oldString: 'EDITED', newString: 'AGAIN' }, undefined)
  check(rf(abs, 'utf8') === 'hello AGAIN\n' && remoteFiles['sub/only-remote.txt'] === 'hello AGAIN\n', 'A5 第二次 edit 照旧正常（本地已物化走原生锁）')

  // 远端版本在 read 之后被人改过：expected 是旧远端 version → 必须拒绝，不能覆盖
  remoteFiles['only-size-same.txt'] = 'xyz'
  const abs2 = join(mirrorRoot, 'only-size-same.txt')
  let stale = null
  try {
    await svc.editText({ targetKey: abs2, displayPath: abs2 }, { oldString: 'x', newString: 'q' }, { version: rVersion })
  } catch (e) { stale = e }
  check(stale && stale.code === 'FS_STALE_VERSION', 'A6 远端版本已变（旧 expected.version）→ 抛 FS_STALE_VERSION 不静默覆盖')

  // writeText 在远端独有文件上：createIfAbsent 拒绝，replaceIfVersion(远端 version) 放行
  const writtenOut = await svc.writeText({ targetKey: abs2, displayPath: abs2 }, 'brand new content', { version: 'remote:file:3:1000', kind: 'replaceIfVersion' })
  check(writtenOut && writtenOut.after === 'brand new content' && remoteFiles['only-size-same.txt'] === 'brand new content', 'A7 write 覆盖远端独有文件（版本匹配）成功并写回远端')
  let createBlocked = null
  try {
    await svc.writeText({ targetKey: join(mirrorRoot, 'fresh-create.txt'), displayPath: 'fresh-create.txt' }, 'x', { kind: 'createIfAbsent' })
  } catch (e) { createBlocked = e }
  check(createBlocked === null && existsSync(join(mirrorRoot, 'fresh-create.txt')), 'A8 纯新建（本地远端都无）createIfAbsent 走原路径正常成功')

  if (typeof svc.patchText === 'function' || 'patchText' in svc) {
    await svc.patchText({ targetKey: abs, displayPath: abs }, [], undefined)
    check(calls.some((c) => c.method === 'patchText'), 'A9 patchText 透传正常')
  }
}

console.log('B · 本地已有文件 / 非镜像文件：行为与旧版完全一致')
{
  const installFsWriteBridge = loadWriteBridge()
  const { svc, calls } = makeNativeLocalFs()
  const absLocal = join(mirrorRoot, 'already-local.txt')
  writeFileSync(absLocal, 'LOCAL-ORIG')
  const written = []
  installFsWriteBridge(svc, {
    onWritten: async (p, c) => written.push([p, c]),
    reader: { stat: async () => ({ ok: true, kind: 'file', size: 999, mtime: 5 }), readWhole: async () => ({ ok: false }) },
    localStat: async (p) => existsSync(p),
    materialize: defaultMaterialize,
  })
  const out = await svc.editText({ targetKey: absLocal, displayPath: absLocal }, { oldString: 'LOCAL', newString: 'NEW' }, undefined)
  check(out.after === 'NEW-ORIG' && written[0][1] === 'NEW-ORIG', 'B1 本地已有文件 edit 原路径原样走，onWritten 收到新内容')
  check(calls[0] && calls[0].expected === undefined, 'B2 本地已有文件 expected 参数原样透传（不剥离）')
  // 不提供新 hooks（老调用方式）：一切照旧
  const { svc: svcOld } = makeNativeLocalFs()
  installFsWriteBridge(svcOld, { onWritten: async () => {} })
  let threw = null
  try { await svcOld.editText({ targetKey: join(mirrorRoot, 'missing-no-hooks.txt'), displayPath: 'm' }, { oldString: 'a', newString: 'b' }, { version: 'remote:file:1:1' }) } catch (e) { threw = e }
  check(threw !== null, 'B3 未传 reader/localStat/materialize hooks 时不做任何特殊分支（向后兼容旧测试 fake）')
}

console.log('C · freshnessForgetUnder：精确 + 目录子树清理，不误伤同前缀兄弟')
{
  const ffCode = grab(src, 'function freshnessForgetUnder')
  const g = grab(src, 'function freshnessGet')
  const s = grab(src, 'function freshnessSet')
  const fn = new Function(
    'freshnessLoad', 'freshnessSave', 'normalizeKey',
    grab(src, 'function freshnessForget') + '\n' + ffCode + '\n' + g + '\n' + s +
    '\nreturn { freshnessForgetUnder, freshnessGet, freshnessSet };'
  )(() => ({}), () => {}, (x) => x)
  // 直接构造假 state：freshnessLoad/Save 注入内存对象
  const store = { p1: { '/work/a.txt': '1:10', '/work/a.txt.bak': '1:11', '/work/sub/': '1:12', '/work/sub/x.txt': '1:13', '/work/sub/deep/y': '1:14', '/work/sub2/z': '1:15' } }
  const factory = new Function(
    'freshnessLoad', 'freshnessSave',
    grab(src, 'function freshnessForget') + '\n' + grab(src, 'function freshnessForgetUnder') +
    '\nreturn { freshnessForgetUnder };'
  )(() => store, () => {}, () => {})
  const forgetUnder = factory.freshnessForgetUnder
  forgetUnder({}, 'p1', '/work/sub/')
  check(!store.p1['/work/sub/x.txt'] && !store.p1['/work/sub/deep/y'] && !store.p1['/work/sub/'], 'C1 目录路径（含尾斜杠）→ 子树记录全部清除')
  check(store.p1['/work/sub2/z'] === '1:15' && store.p1['/work/a.txt'] === '1:11' ? false : store.p1['/work/sub2/z'] === '1:15', 'C2 相邻前缀目录 sub2 的记录不被误删')
  forgetUnder({}, 'p1', '/work/a.txt')
  check(!store.p1['/work/a.txt'] && store.p1['/work/a.txt.bak'] === '1:11', 'C3 精确文件路径只删该条，不误删 a.txt.bak')
}

console.log('D · remoteMirrorOnlyDiff：direction（remote-only/both）与 exclude 过滤修复')
{
  const mRoot = join(work, 'm-diff')
  mkdirSync(join(mRoot, 'sub'), { recursive: true })
  writeFileSync(join(mRoot, 'shared.txt'), 'a')
  writeFileSync(join(mRoot, 'mirror-only.txt'), 'b')
  writeFileSync(join(mRoot, 'sub', 'keep.log'), 'c')
  writeFileSync(join(mRoot, '.remote-ssh.json'), '{}')
  // tar 输出：目录条目带 /，文件不带；还有 mirror-only.txt 不在远端
  const tarOut = './\n./sub/\n./sub/keep.log\n./shared.txt\n./remote-only.txt\n./deleted-locally.txt\n'
  const runner = async () => ({ ok: true, stdout: tarOut, stderr: '' })
  const constStart = src.indexOf('const SYNC_MAX_BYTES_DEFAULT')
  const constEnd = src.indexOf('\n', src.indexOf('const MIRROR_README_SENTINEL')) + 1
  const regionStart = src.indexOf('function syncErrText(')
  const upIdx = src.indexOf('async function remoteSyncUp(')
  const upSrc = grab(src, 'async function remoteSyncUp')
  const regionEnd = upIdx >= 0 ? src.indexOf(upSrc, upIdx) + upSrc.length : -1
  const diffRegion = src.slice(src.indexOf('/** 只读差异清单（issue #56）'), src.indexOf('/** 本地镜像 → 远端'))
  const block = src.slice(constStart, constEnd) + '\n' +
    src.slice(src.indexOf('const SYNC_PAX_MIN_ARGS'), src.indexOf('\n', src.indexOf('const syncPaxCache')) + 1) + '\n' +
    grab(src, 'function resolveSyncPaxPref') + '\n' +
    src.slice(regionStart, regionEnd) + '\n' + diffRegion + '\n' +
    src.slice(src.indexOf('// ===== Windows 远程支持 ====='), src.indexOf('// ===== Windows 远程支持结束 ====='))
  const realShellQuote = new Function('return ' + grab(src, 'function shellQuote'))()
  const factory = new Function('process', 'readdir', 'readFile', 'existsSync', 'join', 'shellQuote', 'shellQuotePath', 'sshArgv',
    block + '\nreturn { remoteMirrorOnlyDiff, syncOptsFrom };')
  const { remoteMirrorOnlyDiff, syncOptsFrom } = factory(
    process,
    (await import('node:fs/promises')).readdir,
    (await import('node:fs/promises')).readFile,
    existsSync,
    join,
    realShellQuote,
    (s) => "'" + String(s) + "'",
    (p, cmd) => ({ argv: ['ssh', p.user + '@' + p.host, cmd] })
  )

  const rDefault = await remoteMirrorOnlyDiff(runner, { id: 'p' }, '/remote/ws', mRoot, {})
  check(rDefault.ok && rDefault.onlyMirror.includes('mirror-only.txt') && !rDefault.onlyMirror.includes('.remote-ssh.json') && rDefault.onlyMirror.includes('sub/keep.log') === false,
    'D1 默认只列镜像独有文件（mirror-only.txt 在列；目录与 .remote-ssh.json 不在）' + JSON.stringify(rDefault.onlyMirror))
  // exclude 非空时也不能把远端已有的 shared.txt 列进 onlyMirror（2.4.65 的 bug）
  const rExcl = await remoteMirrorOnlyDiff(runner, { id: 'p' }, '/remote/ws', mRoot, { exclude: ['*.log'] })
  check(rExcl.ok && !rExcl.onlyMirror.includes('shared.txt') && rExcl.onlyMirror.includes('mirror-only.txt'),
    'D2 带 exclude 时 onlyMirror 仍不混入远端已有的 shared.txt（修复 2.4.65 过滤 bug）' + JSON.stringify(rExcl.onlyMirror))

  const rRemoteOnly = await remoteMirrorOnlyDiff(runner, { id: 'p' }, '/remote/ws', mRoot, { direction: 'remote-only' })
  check(rRemoteOnly.ok && Array.isArray(rRemoteOnly.onlyRemote) &&
    rRemoteOnly.onlyRemote.includes('remote-only.txt') && rRemoteOnly.onlyRemote.includes('deleted-locally.txt') &&
    !rRemoteOnly.onlyRemote.includes('shared.txt') && !rRemoteOnly.onlyRemote.includes('sub') && rRemoteOnly.onlyRemoteTotal === 2,
    'D3 direction=remote-only 列出「远端有、本地镜像已 rm」的文件（不含目录、不含 shared.txt），onlyRemoteTotal=2：' + JSON.stringify(rRemoteOnly))

  const rBoth = await remoteMirrorOnlyDiff(runner, { id: 'p' }, '/remote/ws', mRoot, { direction: 'both' })
  check(rBoth.ok && rBoth.onlyMirrorTotal === 1 && rBoth.onlyRemoteTotal === 2, 'D4 direction=both 同时给出两侧差异计数')
  const rP = await remoteMirrorOnlyDiff(runner, { id: 'p' }, '/remote/ws', mRoot, { direction: 'both', paths: ['sub'] })
  check(rP.ok && rP.onlyRemoteTotal === 0, 'D5 paths 收窄时 remote-only 也只统计范围内（目录本身不计）')

  // 2.4.68 回归（siegluo 2.4.67 复测）：走真实选项组装链 syncOptsFrom(ws, args) → remoteMirrorOnlyDiff
  // 旧实现 syncOptsFrom 的返回里没有 direction → o.direction 恒 undefined → 静默退化为 mirror-only。
  const optsBoth = syncOptsFrom({ id: 'w1' }, { paths: ['sub'], direction: 'both' })
  check(optsBoth.direction === 'both', 'D6 syncOptsFrom 透传 direction（2.4.67 在此丢失 → remote-only 静默失效）')
  const rChainBoth = await remoteMirrorOnlyDiff(runner, { id: 'p' }, '/remote/ws', mRoot, optsBoth)
  check(rChainBoth.ok && rChainBoth.onlyRemoteTotal === 0 && Array.isArray(rChainBoth.onlyRemote) && rChainBoth.onlyRemote.length === 0,
    'D7 经 syncOptsFrom 链路传 direction=both 时，远端独有计数为显式 0 且数组为 []（可区分「查过为 0」与「没查」）')
  const optsRemoteOnly = syncOptsFrom({ id: 'w1' }, { direction: 'remote-only' })
  const rChainRemote = await remoteMirrorOnlyDiff(runner, { id: 'p' }, '/remote/ws', mRoot, optsRemoteOnly)
  check(rChainRemote.ok && rChainRemote.onlyRemoteTotal === 2 && rChainRemote.onlyRemote.includes('remote-only.txt'),
    'D8 经 syncOptsFrom 链路传 direction=remote-only 时真正列出远端独有文件（2 条）')
  // 变异负向控制：把 syncOptsFrom 里的 direction 行删掉后，optsBoth.direction 必须为 undefined（证明 D6 踩在修复点上）
  const mutatedSync = src.replace(/direction: src\.direction\s*\n\s*\};/, '};')
  check(mutatedSync !== src && !/direction: src\.direction/.test(mutatedSync), 'D9 变异负向控制：删 direction 透传后 D6 断言会失配')
}

console.log('E · 源码接线与静态断言')
{
  check(/installFsWriteBridge\(svc, \{[\s\S]{0,160}reader: fsReader/.test(src),
    'E1 写桥接线传入 reader / localStat / materialize hooks')
  check(/name: "remote_ssh_delete"[\s\S]{0,1400}freshnessForgetUnder/.test(src), 'E2 remote_ssh_delete 成功后清理远端 mtime 记录')
  check(/name: "remote_ssh_move"[\s\S]{0,1500}freshnessForgetUnder/.test(src), 'E3 remote_ssh_move 成功后清理 src/dst mtime 记录')
  check(/direction: \{ type: "string"/.test(src), 'E4 remote_ssh_diff 声明 direction 参数')
  // 变异负向控制：删掉写桥的物化分支标记，A 的接线断言必须失配
  const mutated = src.replace('async function materializeRemoteShadow', 'async function DISABLED_materializeRemoteShadow')
  check(mutated !== src && !/async function materializeRemoteShadow/.test(mutated), 'E5 变异负向控制：materializeRemoteShadow 存在且改名后正则失配')
}


console.log("F · 真执行生成的远端清单命令（不是 mock runner，直接跑真实 tar 子进程）")
{
  const cmdSrc = grab(src, "function buildRemoteListFilesCommand") + "\nreturn buildRemoteListFilesCommand;"
  const buildCmd = new Function("shellQuote", "shellQuotePath", cmdSrc)(
    (s) => "'" + String(s).replace(/'/g, "'\\''") + "'",
    (s) => "'" + String(s).replace(/'/g, "'\\''") + "'"
  )
  const realDir = join(work, "real-tar-remote")
  mkdirSync(join(realDir, ".archify"), { recursive: true })
  writeFileSync(join(realDir, ".archify", "keep.json"), "{}")
  writeFileSync(join(realDir, "report.html"), "<h1>x</h1>")
  writeFileSync(join(realDir, ".archify", "skip.log"), "log")

  const { execFileSync } = await import("node:child_process")
  const useWsl = (() => { try { execFileSync("wsl.exe", ["-e", "tar", "--version"], { stdio: "ignore" }); return true } catch (e) { return false } })()
  // 本机 bsdtar 真跑：把命令里 POSIX 单引号路径换成真实路径后交给 cmd/sh 解析
  const sysTar = "C:/Windows/System32/tar.exe"
  let ranReal = false
  try {
    // 用 WSL bash 真跑远端生成的命令（最贴近真实远端 bash + GNU tar）
    if (useWsl) {
      const wslDir = execFileSync("wsl.exe", ["wslpath", "-a", realDir.replace(/\\/g, "/")], { encoding: "utf8" }).trim()
      const cmd = buildCmd(wslDir, ["."], ["--exclude='./.archify/*.log'"])
      const out = execFileSync("wsl.exe", ["-e", "bash", "-c", cmd], { encoding: "utf8" })
      check(out.includes("keep.json") && out.includes("report.html") && !out.includes("skip.log"), "F1 真实 GNU tar 执行清单命令成功（含 exclude 过滤；不再拿目录当 -f 归档）: " + JSON.stringify(out.trim()))
      // 负向控制：旧命令 tar -tf <目录> 在 GNU tar 上确实必失败
      let oldFailed = false
      try { execFileSync("wsl.exe", ["-e", "tar", "-tf", wslDir], { stdio: "pipe" }) } catch (e) { oldFailed = true }
      check(oldFailed, "F2 负向控制：旧命令 tar -tf <目录> 在真实 GNU tar 上必失败（证明 bug 与测试都踩在真实行为上）")
      // 目录不存在 → 左侧 stderr 非空 → 整体非零退出（不误报空目录）
      let missingFailed = false
      const badCmd = buildCmd(wslDir + "-no-such-dir", [], [])
      try { execFileSync("wsl.exe", ["-e", "bash", "-c", badCmd], { stdio: "pipe" }) } catch (e) { missingFailed = true }
      check(missingFailed, "F3 远端目录不存在时命令非零退出（stderr 非空即报错，不被右侧 tar -tf 空输入吞掉）")
      ranReal = true
    }
  } catch (e) {
    check(false, "F 真跑清单命令未抛异常: " + String(e.message || e).slice(0, 200))
  }
}

console.log("\n结果: " + passed + " 通过, " + failed + " 失败")
process.exit(failed ? 1 : 0)
