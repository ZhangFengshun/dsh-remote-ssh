/**
 * PR #45（Windows 远程支持）的两轮补充回归。
 *
 * 第一轮（2.4.52，review 时发现的三处漏改）：侧边栏保存 / 流式上传 / remoteMtimeInfo 仍在拼 POSIX 命令。
 * 第二轮（真机复测 #44 时发现）：
 *   1. 侧边栏保存**写之前**的「读头部」（乐观锁 + BOM / 行尾探测）还是 POSIX 的 `stat`/`tail -c`，
 *      于是 Windows 远程上保存任何文件都在第一步失败 —— 2.4.52 只补了写、没补读；
 *   2. 「exec + stdin → PowerShell」这条路只可靠到一小段：真机上 65 KB 能全部读到但 EOF 不来、
 *      131 KB 只到 108544 字节、1–2 MB 在 0.8–0.9 MB 处停住（同一条通道上原生的 find 读 5 MB 没问题）。
 *      所以 `ReadToEnd()` 式的写入和整条流靠 EOF 收尾的 `winUploadScript` 都会挂。
 *
 * 现在的做法：stdin 写入按**声明的长度**读（不等 EOF），超过 WIN_STDIN_B64_MAX 的内容走 scp
 * （与 ssh 同目录的 scp.exe、同一套连接参数与口令通道），scp 用不了再按 WIN_STDIN_CHUNK 分块追加。
 */
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { readFile as fsReadFile, rm as fsRm, open as fsOpen } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { tmpdir, homedir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(join(root, 'lib', 'index.js'), 'utf8')

let pass = 0
let fail = 0
const check = (cond, label) => {
  if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) }
}

const WIN_START = '// ===== Windows 远程支持 ====='
const WIN_END = '// ===== Windows 远程支持结束 ====='
const winBlock = (text) => {
  const a = text.indexOf(WIN_START)
  const b = text.indexOf(WIN_END)
  if (a < 0 || b < 0 || b <= a) throw new Error('找不到 Windows 远程支持块')
  return text.slice(a, b)
}

function grab(text, name) {
  const start = text.indexOf(name)
  if (start < 0) throw new Error('源码里找不到: ' + name)
  const declStart = text.lastIndexOf('\n', start)
  let i = text.indexOf('{', start)
  let depth = 0
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') { depth--; if (depth === 0) break }
  }
  return text.slice(declStart + 1, i + 1)
}

const decode = (cmd) => Buffer.from(String(cmd).split('-EncodedCommand ')[1] || '', 'base64').toString('utf16le')

const sandboxTmp = mkdtempSync(join(tmpdir(), 'rssh-win-put-'))

/** 真实源码的沙箱：Windows 整块 helper + 它们真实引用到的模块级依赖；runRemote / subprocess 是注入的假出口。 */
function sandbox(text, reply) {
  const calls = []
  const stdins = []
  const code = [
    'let cachedSshPath;',
    winBlock(text),
    grab(text, 'function profileKey'),
    grab(text, 'function sshExecutablePath'),
    grab(text, 'function expandSshPath'),
    grab(text, 'function sshArgv'),
    grab(text, 'function shellQuote'),
    grab(text, 'function shellQuotePath'),
    grab(text, 'function sanitizeErrLine'),
    grab(text, 'function parseStatFrame'),
    grab(text, 'function resolveTimeoutMs'),
    grab(text, 'function abortError'),
    grab(text, 'function withTimeout'),
    grab(text, 'function stripPqBanner'),
    grab(text, 'function statFrameSnippet'),
    grab(text, 'function errSnippet'),
    grab(text, 'function buildReadCommand'),
    grab(text, 'function buildReadPageCommand'),
    grab(text, 'function buildRemoteEntryCommand'),
    grab(text, 'function parseRemoteEntry'),
    grab(text, 'function makeMirrorFsReader'),
    'const FS_ENTRY_MARK = "__DSH_FSENTRY__";',
    'const syncErrText = (e) => String(e && e.message ? e.message : e);',
    'const MAX_BYTES = ' + 4 * 1024 * 1024 + ';',
    'const SYNC_TIMEOUT_MS_DEFAULT = ' + 10 * 60 * 1000 + ';',
    'const DSH_ST_MARK = "__DSH_ST__";',
    'async function runRemote(subprocess, p, cmd, stdinData, maxBytes, extraOpts, timeoutMs) { return { ok: true, stdout: "__DSH_PROBE__Windows_NT__", stderr: "", exitCode: 0 }; }',
    grab(text, 'async function remoteMtimeInfo'),
    'return { remoteMtimeInfo, isWinRemote, winRemoteState, profileKey, setWinRemoteSubprocess, winStatReadScript, winSizeOfScript, winReadStdinB64, winWriteFullScript, winWriteAppendScript,' +
      '  scpExecutablePath, winScpRemotePath, winScpArgv, winPutBytes, winEntryScript, parseRemoteEntry, makeMirrorFsReader, WIN_STDIN_B64_MAX, WIN_STDIN_CHUNK };'
  ].join('\n')
  const sb = new Function('tmpdir', 'readFile', 'rm', 'open', 'writeFileSync', 'existsSync', 'join', 'dirname', '__calls', '__stdins', 'runner',
    code)(() => sandboxTmp, fsReadFile, fsRm, fsOpen, writeFileSync, existsSync, join, dirname, calls, stdins,
    async (p, cmd, stdin) => { calls.push(String(cmd)); stdins.push(stdin); return reply ? reply(String(cmd), stdin) : OK('') })
  sb.setWinRemoteSubprocess({ spawn() {}, kill() {} })
  sb.calls = calls
  sb.stdins = stdins
  return sb
}

const OK = (stdout) => ({ ok: true, exitCode: 0, stdout: stdout, stderr: '', truncated: false })

/** 假的 subprocess：记录每次 spawn 的参数；scp 的退出码 / stderr 可配。 */
function fakeSubprocess(opts) {
  const o = opts || {}
  const rec = { spawns: [], terminated: 0, spawn: null }
  rec.spawn = (spec) => {
    rec.spawns.push(spec)
    return {
      spec,
      stdin: { write() { return true }, end() {}, destroyed: false },
      collected: {
        stdout: { readFrom: () => ({ text: '', nextOffset: 0, lossy: false }) },
        stderr: { readFrom: () => ({ text: o.stderr || '', nextOffset: 0, lossy: false }) }
      },
      done: Promise.resolve({ exitCode: o.exitCode === undefined ? 0 : o.exitCode, signal: '' }),
      terminate() { rec.terminated++ }
    }
  }
  return rec
}

const P = { id: 'p1', host: 'win-a.example.com', port: 2222, user: 'user', authMethod: 'key', keyPath: '/k' }
const TARGET = String.raw`C:\work\it's here\报告 1.txt`
const DEST = "user@win-a.example.com:C:/work/it's here/报告 1.txt"   // scp 的目标路径不加引号、' 不翻倍（那是 PS 字面量的事）
/** 假 runner 的应答：只有「量字节数」那条命令需要回数，其余回空。 */
const sizeReply = (n) => (cmd) => (/\.Length\)/.test(decode(cmd)) ? OK(String(n)) : OK(''))
const isWrite = (cmd) => decode(cmd).includes('FromBase64String')

// ───────────────── A. scp 通道的形状 ─────────────────
console.log('A. scp 通道（大块内容的 carrier）')
{
  const sb = sandbox(src)
  const built = sb.winScpArgv(P, String.raw`C:\tmp\x.bin`, TARGET)
  const a = built.argv
  check(a[0] === sb.scpExecutablePath() && a[1] === '-q', 'A1 可执行文件是 scp（与 ssh 同目录优先），紧跟 -q（不要进度条）')
  check(a.indexOf('-P') > 0 && a[a.indexOf('-P') + 1] === '2222' && a.indexOf('-p') < 0, 'A2 端口用 scp 的 -P（ssh 的 -p 已换掉）')
  for (const o of ['StrictHostKeyChecking=accept-new', 'ClearAllForwardings=yes', 'Compression=yes', 'ServerAliveInterval=30', 'BatchMode=yes', 'PreferredAuthentications=publickey']) {
    check(a.indexOf(o) > 0, 'A3 连接参数与 sshArgv 同源：' + o)
  }
  check(a.indexOf('-i') > 0 && a.indexOf('PreferredAuthentications=publickey') > 0, 'A4 密钥认证的 -i / BatchMode 照带')
  check(!a.some((x) => /^-tt$/.test(x) || /[\\/]ssh(\.exe)?$/.test(x)), 'A5 不带 tty、不带 ssh 本体')
  check(a[a.length - 2] === String.raw`C:\tmp\x.bin` && a[a.length - 1] === DEST, 'A6 末尾两项：本地文件 → user@host:远端路径（反斜杠归一成 /，路径不另加引号）')
  const pj = sandbox(src).winScpArgv(Object.assign({}, P, { proxyJump: 'bastion' }), String.raw`C:\tmp\x.bin`, TARGET)
  check(pj.argv.indexOf('ProxyJump=bastion') > 0, 'A7 跳板机的 -o ProxyJump 照带')
  const nil = sandbox(src)
  check(nil.winScpArgv(P, String.raw`C:\tmp\x.bin`, '~/proj/x.txt') === null, 'A8 远端路径是 ~/x（scp 不展开）→ 不走 scp（返回 null）')
  check(nil.winScpArgv(P, String.raw`C:\tmp\x.bin`, String.raw`\\srv\share\x.txt`) === null, 'A9 UNC 路径 → 不走 scp')
  check(nil.winScpRemotePath(String.raw`c:\WORK\a b.txt`) === 'c:/WORK/a b.txt', 'A10 盘符绝对路径原样保留（大小写、空格不动）')
  process.env.DSH_REMOTE_SSH_SCP = '0'
  let off = null
  try { off = sandbox(src).winScpArgv(P, String.raw`C:\tmp\x.bin`, TARGET) } finally { delete process.env.DSH_REMOTE_SSH_SCP }
  check(off === null, 'A11 DSH_REMOTE_SSH_SCP=0 关掉 scp（强制走分块 stdin）')
  check(sb.WIN_STDIN_B64_MAX === 48 * 1024 && sb.WIN_STDIN_CHUNK === 36 * 1024 && Math.ceil(sb.WIN_STDIN_CHUNK / 3) * 4 === sb.WIN_STDIN_B64_MAX,
    'A12 分块 36 KiB 编码后恰好是单次 stdin 上限 48 KiB')
}

// ───────────────── B. remoteMtimeInfo：Windows 走 stat 帧 ─────────────────
{
  console.log('B. remoteMtimeInfo 在 Windows 远程上返回同一份 stamp')
  const rec = (sb, out) => async (p, cmd) => { sb.calls.push(String(cmd)); return out }

  const sb = sandbox(src)
  const r = await sb.remoteMtimeInfo(rec(sb, OK('__DSH_ST__1234:1767000000\n')), P, String.raw`C:\work\a.txt`)
  check(sb.calls.length === 1, '只发一条命令（探测已缓存，不再多一个 RTT）')
  check(sb.calls[0].indexOf('-EncodedCommand') > 0, '命令走 PowerShell 通道')
  check(sb.calls[0].indexOf('stat -c') < 0, '负向控制：不再拼 POSIX stat')
  check(r.ok && r.exists && r.stamp === '1234:1767000000', 'stamp 与 POSIX 分支同形（size:mtime）')

  const sbErr = sandbox(src)
  const rErr = await sbErr.remoteMtimeInfo(rec(sbErr, OK('__DSH_ST__ERR:no such file\n')), P, String.raw`C:\work\gone.txt`)
  check(rErr.ok && rErr.exists === false, 'ERR 帧 → 存在但读不到（exists=false，不冒充"状态未知"）')

  const sbNO = sandbox(src)
  const rNo = await sbNO.remoteMtimeInfo(rec(sbNO, { ok: false, exitCode: 1, stdout: '', stderr: 'boom' }), P, String.raw`C:\work\x`)
  check(rNo.ok === false && rNo.exists === false, '命令失败 → 状态未知（护栏里按 unknown 处理，不当成被改过）')

  // POSIX 分支的对照：同一条路径仍按 `stat -c'%s %Y'` 解析（负向控制）
  const sbPosix = sandbox(src)
  sbPosix.setWinRemoteSubprocess(null)
  const rPosix = await sbPosix.remoteMtimeInfo(rec(sbPosix, OK('42 1767000001\n')), P, '/tmp/a.txt')
  check(sbPosix.calls[0].indexOf("stat -c'%s %Y'") >= 0, 'POSIX 远端仍走 stat -c（没被 Windows 分支顶掉）')
  check(rPosix.ok && rPosix.stamp === '42:1767000001', 'POSIX stamp 解析不变')
}

// ───────────────── C. winPutBytes：小块一次 ssh，大块 scp，回退分块 ─────────────────
console.log('C. winPutBytes（侧边栏保存 / 模型工具 / 写回桥 / 上传共用的 Windows 写入入口）')
{
  const small = Buffer.from('hello 中文 ✓\n'.repeat(60))            // ~1.2 KB
  const sb = sandbox(src)
  const sub = fakeSubprocess()
  const r = await sb.winPutBytes((p, cmd, stdin) => { sb.calls.push(String(cmd)); sb.stdins.push(stdin); return OK('') }, sub, P, TARGET, { buf: small })
  const b64 = small.toString('base64')
  check(r.ok && sb.calls.length === 1 && sub.spawns.length === 0, 'C1 小块：一次 ssh，不起 scp')
  check(sb.stdins[0] === b64, 'C2 stdin 就是对应的 base64')
  const d = decode(sb.calls[0])
  check(d.includes('$n=' + b64.length + 'L;') && d.includes('[IO.File]::WriteAllBytes(') && !d.includes('Append') && !d.includes('ReadToEnd'),
    'C3 脚本按声明的 base64 长度读 stdin（不等 EOF），覆盖写')
  check(d.includes("C:\\work\\it''s here\\报告 1.txt"), 'C4 路径按 PS 单引号字面量转义（\' 翻倍）')

  const empty = await sandbox(src).winPutBytes((p, cmd, stdin) => { check(stdin === '', 'C5a 空内容 → stdin 是空串'); return OK('') }, fakeSubprocess(), P, TARGET, { buf: Buffer.alloc(0) })
  check(empty.ok, 'C5b 空内容也能写（建空文件）')

  let threw = false
  try { sb.winReadStdinB64() } catch (e) { threw = true }
  check(threw, 'C6 不声明长度直接抛错（绝不回落到「等 EOF」的旧写法）')

  const big = randomBytes(300 * 1024)                           // 300 KB：远超单次 stdin 上限
  const chunksOf = (buf) => Math.ceil(buf.length / sb.WIN_STDIN_CHUNK)

  // C7 scp 成功：只 spawn 一次 scp，runner 只被用来量一次字节数；临时文件已删
  const sbOk = sandbox(src, sizeReply(big.length))
  const subOk = fakeSubprocess()
  const rOk = await sb.winPutBytes((p, cmd, stdin) => { sbOk.calls.push(String(cmd)); sbOk.stdins.push(stdin); return sizeReply(big.length)(cmd) }, subOk, P, TARGET, { buf: big })
  const localArg = subOk.spawns.length ? subOk.spawns[0].argv[subOk.spawns[0].argv.length - 2] : ''
  check(rOk.ok && rOk.bytes === big.length, 'C7 大块 + scp 可用：经 scp 传输，复核字节数后返回 ok')
  check(subOk.spawns.length === 1 && subOk.spawns[0].stdio.stdin === 'ignore' && subOk.spawns[0].argv[subOk.spawns[0].argv.length - 1] === DEST,
    'C8 只起一次 scp（stdin ignore，目标 user@host:远端路径）')
  check(sbOk.calls.length === 1 && /\.Length\)/.test(decode(sbOk.calls[0])) && sbOk.stdins[0] === undefined, 'C9 runner 只量了一次远端字节数（不再走 stdin）')
  check(localArg !== TARGET && !existsSync(localArg), 'C10 scp 用的本地临时文件传完即删')

  // C11 scp 失败 → 分块追加
  const sbFail = sandbox(src, sizeReply(big.length))
  const subFail = fakeSubprocess({ exitCode: 255, stderr: 'scp: Connection closed' })
  const rFail = await sb.winPutBytes((p, cmd, stdin) => { sbFail.calls.push(String(cmd)); sbFail.stdins.push(stdin); return sizeReply(big.length)(cmd) }, subFail, P, TARGET, { buf: big })
  const writes = sbFail.calls.filter(isWrite)
  const n = chunksOf(big)
  check(rFail.ok && rFail.bytes === big.length, 'C11 scp 失败（exit 255）→ 自动回退分块 stdin，最终仍写成功')
  check(writes.length === n && subFail.spawns.length === 1, 'C12 分块数 = ceil(字节 / 36 KiB)（scp 只试了一次）')
  check(!decode(writes[0]).includes('[IO.FileMode]::Append') && writes.slice(1).every((c) => decode(c).includes('[IO.FileMode]::Append')),
    'C13 首块覆盖写，其余追加')
  check(sbFail.stdins.filter((s) => s !== undefined).every((s) => s.length <= sb.WIN_STDIN_B64_MAX), 'C14 每一块的 base64 都不超过单次 stdin 上限')
  check(writes.every((c, i) => decode(c).includes('$n=' + sbFail.stdins[sbFail.calls.indexOf(c)].length + 'L;')), 'C15 每一块都按自己的长度声明')
  check(Buffer.concat(sbFail.stdins.filter((s) => s !== undefined).map((s) => Buffer.from(s, 'base64'))).equals(big), 'C16 各块解码后拼回的字节与原内容逐字节相同')
  check(!existsSync(subFail.spawns[0].argv[subFail.spawns[0].argv.length - 2]), 'C17 scp 那次的临时文件也删了')

  // C18 DSH_REMOTE_SSH_SCP=0：根本不起 scp，直接分块
  process.env.DSH_REMOTE_SSH_SCP = '0'
  const sbOff = sandbox(src, sizeReply(big.length))
  const subOff = fakeSubprocess()
  let rOff = null
  try { rOff = await sbOff.winPutBytes((p, cmd, stdin) => { sbOff.calls.push(String(cmd)); sbOff.stdins.push(stdin); return sizeReply(big.length)(cmd) }, subOff, P, TARGET, { buf: big }) } finally { delete process.env.DSH_REMOTE_SSH_SCP }
  check(rOff.ok && subOff.spawns.length === 0 && sbOff.calls.filter(isWrite).length === n, 'C18 关掉 scp：不起 scp，直接分块')

  // C19 ~/x 这类路径不走 scp（scp 不展开 ~）→ 直接分块
  const sbTilde = sandbox(src, sizeReply(big.length))
  const subTilde = fakeSubprocess()
  const rTilde = await sb.winPutBytes((p, cmd, stdin) => { sbTilde.calls.push(String(cmd)); sbTilde.stdins.push(stdin); return sizeReply(big.length)(cmd) }, subTilde, P, '~/proj/big.bin', { buf: big })
  check(rTilde.ok && subTilde.spawns.length === 0 && sbTilde.calls.filter(isWrite).length === n, 'C19 ~/x 路径：不走 scp，直接分块')

  // C20 scp 成功但远端字节数对不上 → 也回退分块
  const sbWrong = sandbox(src, sizeReply(big.length + 1))
  const subWrong = fakeSubprocess()
  const rWrong = await sb.winPutBytes((p, cmd, stdin) => { sbWrong.calls.push(String(cmd)); sbWrong.stdins.push(stdin); return sizeReply(big.length + 1)(cmd) }, subWrong, P, TARGET, { buf: big })
  check(subWrong.spawns.length === 1 && sbWrong.calls.filter(isWrite).length === n && rWrong.ok === false, 'C20 scp 说成功、字节数却对不上 → 回退分块；分块后仍对不上 → 如实报失败')

  // C21 scp 失败 + 中间一块也失败 → 报出第几块，并带上 scp 的原因
  const sbBoth = sandbox(src, sizeReply(big.length))
  const subBoth = fakeSubprocess({ exitCode: 255, stderr: 'scp: Connection closed' })
  let count = 0
  const rBoth = await sb.winPutBytes((p, cmd, stdin) => {
    sbBoth.calls.push(String(cmd)); sbBoth.stdins.push(stdin)
    if (isWrite(cmd) && ++count === 2) return { ok: false, exitCode: 1, stdout: '', stderr: 'disk full', error: '', truncated: false }
    return sizeReply(big.length)(cmd)
  }, subBoth, P, TARGET, { buf: big })
  check(!rBoth.ok && /分块写入第 2\/\d+ 块失败/.test(rBoth.error) && /scp 未成功：.*Connection closed/.test(rBoth.error) && /disk full/.test(rBoth.error),
    'C21 scp 失败 + 第 2 块也失败 → 错误里写明第几块、scp 的原因、这一块的原因')

  // C22 { file, size } 来源（上传的临时文件）：scp 直接用这个文件，不再另落临时文件
  const staged = join(sandboxTmp, 'staged.bin')
  writeFileSync(staged, big)
  const sbFile = sandbox(src, sizeReply(big.length))
  const subFile = fakeSubprocess()
  const rFile = await sb.winPutBytes((p, cmd, stdin) => { sbFile.calls.push(String(cmd)); sbFile.stdins.push(stdin); return sizeReply(big.length)(cmd) }, subFile, P, TARGET, { file: staged, size: big.length })
  check(rFile.ok && subFile.spawns.length === 1 && subFile.spawns[0].argv[subFile.spawns[0].argv.length - 2] === staged && existsSync(staged),
    'C22 已落盘的来源文件：scp 直接用它（调用方负责删）')
  const smallPath = join(sandboxTmp, 'small.bin')
  writeFileSync(smallPath, small)
  const sbFileSmall = sandbox(src)
  const subFileSmall = fakeSubprocess()
  const rFileSmall = await sb.winPutBytes((p, cmd, stdin) => { sbFileSmall.calls.push(String(cmd)); sbFileSmall.stdins.push(stdin); return OK('') }, subFileSmall, P, TARGET, { file: smallPath, size: small.length })
  check(rFileSmall.ok && subFileSmall.spawns.length === 0 && sbFileSmall.stdins[0] === b64, 'C23 来源文件是小块：读出来走一次 stdin')

  // C24 取消信号透传给 scp
  const sbAbort = sandbox(src, sizeReply(big.length))
  const subAbort = fakeSubprocess()
  const ac = new AbortController(); ac.abort()
  const rAbort = await sb.winPutBytes((p, cmd, stdin) => { sbAbort.calls.push(String(cmd)); sbAbort.stdins.push(stdin); return sizeReply(big.length)(cmd) }, subAbort, P, TARGET, { buf: big }, ac.signal)
  check(rAbort.ok === false && rAbort.isAbort === true && subAbort.spawns.length === 1 && sbAbort.calls.filter(isWrite).length === 0,
    'C24 预取消的 signal：scp 被中止后直接返回 isAbort，不再回退分块（用户要停，就别再起几十条 ssh）')
}

// ───────────────── D. 三处调用点真的分流了 ─────────────────
console.log('D. 保存与上传两处调用点（源码形状）')
{
  const saveBlock = src.slice(src.indexOf('const winSave = await isWinRemote(profile);'), src.indexOf('if (!wr || !wr.ok)'))
  check(/buildReadPageCommand\(remotePath, 0, 65536, winSave\)/.test(saveBlock), 'D1 侧边栏保存：写之前「读头部」带 winSave（2.4.52 漏的那一处）')
  check(/winSave \? await winPutBytes\(runPooled, subprocess, profile, remotePath, \{ buf: bytes \}\)/.test(saveBlock), 'D2 侧边栏保存：Windows 走 winPutBytes')
  check(/: await runPooled\(profile, "base64 -d > " \+ shellQuotePath\(remotePath\), b64, b64\.length \+ 65536, true\);/.test(saveBlock), 'D3 POSIX 分支保持原样（负向控制：没被整段替换掉）')

  const upBlock = grab(src, 'async function streamRemoteUpload')
  check(/if \(await isWinRemote\(profile\)\) return streamWinUpload\(profile, target, req, limit\);/.test(upBlock), 'D4 流式上传：Windows 走 streamWinUpload')
  check(/sshArgv\(profile, "cat > " \+ shellQuotePath\(target\), false\)/.test(upBlock), 'D5 POSIX 分支保持原样（cat > target）')
  const winUp = grab(src, 'async function streamWinUpload')
  check(/winPutBytes\(runPooled, subprocess, profile, target, \{ file: tmp, size: size \}\)/.test(winUp) && /await rm\(tmp, \{ force: true \}\)/.test(winUp),
    'D6 streamWinUpload：请求体先落临时文件，交给 winPutBytes，finally 里删临时文件')
  check(/code: "too-large"/.test(winUp), 'D7 超过上限仍然拒绝（too-large）')

  const mtBlock = src.slice(src.indexOf('async function remoteMtimeInfo'), src.indexOf('function freshnessVerdict'))
  check(/winStatReadScript\(remotePath, "stat"\)/.test(mtBlock), 'D8 remoteMtimeInfo：Windows 走 stat 帧')
  check(/parseStatFrame\(out\)/.test(mtBlock), 'D9 帧解析复用 parseStatFrame（不另写一套）')

  // 读影子层：agent 的 read / glob 读「镜像里没有的远端文件」时走这里（进程内 ctx.fs 的回退读取器）
  const rd = grab(src, 'function makeMirrorFsReader')
  check(/buildRemoteEntryCommand\(hit\.remotePath, await isWinRemote\(hit\.profile\), follow\)/.test(rd) &&
    /buildReadCommand\(hit\.remotePath, false, await isWinRemote\(hit\.profile\)\)/.test(rd) &&
    /buildReadPageCommand\(hit\.remotePath, off, len, await isWinRemote\(hit\.profile\)\)/.test(rd),
    'D10 读影子层：stat / readWhole / readRange 都带 win（守卫 E 在 2.4.53 上抓出的第三处漏网）')
  check(/if \(win\) return winEntryScript\(path, follow\);/.test(grab(src, 'function buildRemoteEntryCommand')), 'D11 buildRemoteEntryCommand：Windows 走 winEntryScript（同一条 __DSH_FSENTRY__ 协议）')
}

// ───────────────── D2. 读影子层在 Windows 远程上的行为 ─────────────────
console.log('D2. 读影子层（agent 的 read 读镜像里没有的远端文件）')
{
  const sbE = sandbox(src)
  const e = decode(sbE.winEntryScript(String.raw`C:\work\a.txt`))
  for (const k of ['ABSENT', 'LINK', 'DIR', 'OTHER']) check(e.includes('__DSH_FSENTRY__' + k), 'D2.0 条目探测脚本能回 ' + k)
  check(e.includes("'__DSH_FSENTRY__FILE:'+$it.Length+' '+$mt") && e.includes('ReparsePoint') && e.includes('ItemNotFoundException'),
    'D2.0b FILE:<size> <mtime> 与 POSIX 同形；联接点 / 符号链接按 LINK；不存在按异常类型判（与界面语言无关）')
  check(e.indexOf('ReparsePoint') < e.indexOf('PSIsContainer'), 'D2.0c 先判链接再判目录（目录联接点算 LINK，与 POSIX 先判 -L 一致）')
  const pe = sbE.parseRemoteEntry('__DSH_FSENTRY__FILE:11 1700000000\n')
  check(pe.framed && pe.kind === 'file' && pe.size === 11 && pe.mtime === 1700000000, 'D2.0d 解析器读得回 PS 版的 FILE 行（复用同一个 parseRemoteEntry）')
  check(sbE.parseRemoteEntry('__DSH_FSENTRY__ABSENT\n').kind === 'absent' && sbE.parseRemoteEntry('__DSH_FSENTRY__LINK\n').kind === 'symlink', 'D2.0e ABSENT / LINK 也认')

  const forceWin = (sb) => { sb.winRemoteState.subprocess = {}; sb.winRemoteState.cache.set(sb.profileKey(P), true) }
  const MIRROR = String.raw`C:\mirror\a.txt`
  const reply = (cmd) => decode(cmd).includes('__DSH_FSENTRY__') ? OK('__DSH_FSENTRY__FILE:11 1700000000\n')
    : OK('__DSH_ST__11:1700000000\n' + Buffer.from('hello world').toString('base64'))
  const mkReader = (sb) => sb.makeMirrorFsReader({
    runner: async (p, cmd) => { sb.calls.push(String(cmd)); return reply(cmd) },
    resolveMirror: () => ({ profile: P, remotePath: TARGET }),
    listDir: async () => ({ ok: true, entries: [] })
  })
  const sbWin = sandbox(src); forceWin(sbWin)
  const reader = mkReader(sbWin)
  const st = await reader.stat(MIRROR)
  check(st.ok && st.kind === 'file' && st.size === 11 && st.mtime === 1700000000, 'D2.1 stat：Windows 远程走 PS 条目探测，解析出 file / size / mtime')
  const whole = await reader.readWhole(MIRROR)
  check(whole.ok && Buffer.from(whole.bytes).toString() === 'hello world', 'D2.2 readWhole：Windows 远程走 PS 读帧')
  const range = await reader.readRange(MIRROR, 0, 5)
  check(range.ok && Buffer.from(range.bytes).toString() === 'hello world', 'D2.3 readRange：Windows 远程走 PS 分页帧')
  check(sbWin.calls.length === 3 && sbWin.calls.every((c) => c.indexOf('-EncodedCommand') > 0 && c.indexOf('stat -c') < 0 && c.indexOf('base64 -w0') < 0),
    'D2.4 三条命令都是 PowerShell，没有残留 POSIX')

  const sbPosix = sandbox(src)                       // 关掉平台探测 → isWinRemote 恒为 false
  sbPosix.setWinRemoteSubprocess(null)
  const readerPosix = mkReader(sbPosix)
  await readerPosix.stat(MIRROR); await readerPosix.readWhole(MIRROR); await readerPosix.readRange(MIRROR, 0, 5)
  check(sbPosix.calls.length === 3 && sbPosix.calls[0].indexOf('f=') === 0 && sbPosix.calls[0].includes('[ -L ') &&
    sbPosix.calls[1].indexOf('f=') === 0 && sbPosix.calls[1].includes('base64 -w0') && sbPosix.calls[2].includes('tail -c +1'),
    'D2.5 POSIX 分支原样（负向控制：条目探测 / 整读 / 分页都还是那三条命令）')
}

// ───────────────── E. 守卫：读帧构造器的每一次调用都带 win ─────────────────
// 2.4.52 的保存失败就是「buildReadPageCommand(remotePath, 0, 65536) 少了第四个参数」。
// 按参数个数对拍：buildReadPageCommand 4 个、buildReadCommand 3 个、buildStatCommand 2 个、buildRemoteEntryCommand 2 个，
// 且最后一个带 win。这一条守卫在 2.4.53 的源码上又抓出了第三处漏网：读影子层（agent 的 read）的 stat / readWhole / readRange。
console.log('E. 守卫：读帧构造器的每一次调用都带 win')
const guard = (text) => {
  // 2.4.70：buildRemoteEntryCommand 多了可选的第三参 follow（stat 跟随链接语义）
  const need = { ReadPage: 4, Read: 3, Stat: 2, RemoteEntry: 2 }
  const winIndex = { ReadPage: 3, Read: 2, Stat: 1, RemoteEntry: 1 }
  const splitArgs = (s) => {
    const out = []; let depth = 0; let cur = ''
    for (const ch of s) {
      if (ch === '(' || ch === '[') depth++
      if (ch === ')' || ch === ']') depth--
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue }
      cur += ch
    }
    if (cur.trim()) out.push(cur)
    return out
  }
  const calls = [...text.matchAll(/build(ReadPage|Read|Stat|RemoteEntry)Command\(((?:[^()]|\([^()]*\))*)\)/g)]
  const bad = calls.filter((m) => {
    const args = splitArgs(m[2]).map((a) => a.trim())
    const countOk = m[1] === 'RemoteEntry' ? (args.length === 2 || args.length === 3) : args.length === need[m[1]]
    const win = (args[winIndex[m[1]]] || '')
    return !countOk || !(/^win[A-Za-z]*$/.test(win) || /isWinRemote\(/.test(win))
  }).map((m) => m[0])
  return { total: calls.length, bad: bad }
}
{
  const g = guard(src)
  check(g.total >= 12 && g.bad.length === 0, 'E1 所有 buildReadPageCommand / buildReadCommand / buildStatCommand / buildRemoteEntryCommand 调用都带 win（' + g.total + ' 处）：' + (g.bad.join(' ; ') || '无漏网'))
  const missSrc = src.replace('buildReadPageCommand(remotePath, 0, 65536, winSave)', 'buildReadPageCommand(remotePath, 0, 65536)')
  const gm = guard(missSrc)
  check(missSrc !== src && gm.bad.length === 1 && gm.bad[0] === 'buildReadPageCommand(remotePath, 0, 65536)',
    'E2 负向控制：把保存那一处的 winSave 去掉，守卫正好只抓到它')
  const upstream = 'buildReadCommand(hit.remotePath, false)'
  check(guard('x ' + upstream + ' y').bad.length === 1, 'E3 负向控制：2.4.53 里读影子层的那两处写法，守卫能抓到')
}

// ───────────────── F. 变异控制：把分流删掉，上面的断言必须失配 ─────────────────
console.log('F. 变异控制')
{
  const noSave = src.replace('buildReadPageCommand(remotePath, 0, 65536, winSave)', 'buildReadPageCommand(remotePath, 0, 65536)')
  check(noSave !== src && !/buildReadPageCommand\(remotePath, 0, 65536, winSave\)/.test(noSave), '删掉保存「读头部」的 winSave → D1 / E 失配')

  const noUp = src.replace('    if (await isWinRemote(profile)) return streamWinUpload(profile, target, req, limit);\n', '')
  check(noUp !== src && !/streamWinUpload\(profile, target, req, limit\)/.test(noUp.slice(noUp.indexOf('async function streamRemoteUpload'), noUp.indexOf('let handle;'))),
    '删掉上传分流 → D4 失配')

  const noShadow = src.replace('buildRemoteEntryCommand(hit.remotePath, await isWinRemote(hit.profile), follow)', 'buildRemoteEntryCommand(hit.remotePath, follow)')
  check(noShadow !== src && guard(noShadow).bad.includes('buildRemoteEntryCommand(hit.remotePath, follow)'), '删掉读影子层 stat 的 win → D10 / E 失配')

  const noMtime = src.replace('win ? winStatReadScript(remotePath, "stat")\n      : "stat -c\'%s %Y\' " + shellQuotePath(remotePath)', '"stat -c\'%s %Y\' " + shellQuotePath(remotePath)')
  check(noMtime !== src, '变异点存在（remoteMtimeInfo 的分流能删到）')

  // 「小块 / 大块」的分界被改成恒真：scp 失败后的回退就不再分块（整份 base64 一次 stdin → 真机上会卡住）
  const noCap = src.replace('if (b64Len <= WIN_STDIN_B64_MAX) {', 'if (true) {')
  const sbCap = sandbox(noCap, sizeReply(1))
  const subCap = fakeSubprocess({ exitCode: 255, stderr: 'x' })
  const big = randomBytes(300 * 1024)
  const rCap = await sbCap.winPutBytes((p, cmd, stdin) => { sbCap.calls.push(String(cmd)); sbCap.stdins.push(stdin); return sizeReply(big.length)(cmd) }, subCap, P, TARGET, { buf: big })
  const capWrites = sbCap.calls.filter(isWrite)
  check(noCap !== src && capWrites.length === 1 && sbCap.stdins.filter((s) => s !== undefined)[0].length > sbCap.WIN_STDIN_B64_MAX,
    'F1 小块 / 大块分界改成恒真 → C11–C14（分块 + 每块不超上限）失配')

  // 读够 N 就走的循环被改成死等：声明长度就没了意义（真机上 EOF 不来就挂）
  const noLen = src.replace("if($r -le 0){ break }; $ms.Write($buf,0,$r); $n-=$r", "if($r -le 0){ break }; $ms.Write($buf,0,$r)")
  const sbLen = sandbox(noLen)
  let shape = ''
  try { shape = decode(sbLen.winWriteFullScript(TARGET, 64)) } catch (e) { shape = 'ERR ' + e.message }
  check(noLen !== src && !shape.includes('$n-=$r'), 'F2 读够 N 就走的循环被改坏 → C3 / A10a2 失配')
}

// ───────────────── G. 相对路径：按名字逐层拼，且能在 8.3 短路径根上真跑通 ─────────────────
// 2.4.52 的实现是 `$i.FullName.Substring($root.Length)`：当根的写法与 PowerShell 回报的形态不一致
// （8.3 短路径 C:\Users\ADMINI~1\…、大小写、`/` 与 `\` 混用）时会留下垃圾前缀，@ 引用就指向
// 不存在的目录。这里既钉脚本形状，也在真 PowerShell 上跑一遍（Windows 之外自动跳过）。
{
  console.log('G. 相对路径（glob 相对模式 / @ 引用索引）')
  const genCode = [
    'let cachedSshPath;',
    winBlock(src),
    'const MAX_BYTES = ' + 4 * 1024 * 1024 + ';',
    'const SYNC_TIMEOUT_MS_DEFAULT = ' + 10 * 60 * 1000 + ';',
    grab(src, 'function shellQuote'),
    'const REMOTE_SEARCH_SKIP_DIRS = new Set(["node_modules"]);',
    'const REF_EXCLUDED_DIRS = new Set(["node_modules"]);',
    'const REF_MAX_ENTRIES = 5000; const REF_INDEX_FIND_MAXDEPTH = 3;',
    'return { winGlobScript, winRefIndexScript };'
  ].join('\n')
  let W
  try { W = new Function('tmpdir', 'readFile', 'rm', 'open', 'writeFileSync', 'existsSync', 'join', 'dirname', genCode)(() => sandboxTmp, fsReadFile, fsRm, fsOpen, writeFileSync, existsSync, join, dirname) } catch (e) { W = null }
  if (!W) {
    check(false, '相对路径沙箱装不出来（Windows 块的模块级依赖变了？）')
  } else {
    const globRel = decode(W.winGlobScript('C:\\r', '*.txt', { relative: true, max: 100 }))
    check(globRel.indexOf('function Emit($i,$r)') >= 0, 'G1a glob 相对模式的 Emit 收第二个参数（相对路径）')
    check(globRel.indexOf("$child=$i.Name; if($prefix){ $child=$prefix+'/'+$i.Name }") >= 0, 'G1b 相对路径按名字逐层拼')
    check(globRel.indexOf('Substring($root.Length)') < 0, 'G1c 不再对 FullName 做 Substring 根前缀（负向控制）')
    const refIdx = decode(W.winRefIndexScript('C:\\r'))
    check(refIdx.indexOf("$child=$i.Name; if($prefix){ $child=$prefix+'/'+$i.Name }") >= 0, 'G2a @ 引用索引同样按名字拼')
    check(refIdx.indexOf('Substring($root.Length)') < 0, 'G2b @ 引用索引不再 Substring')
  }

  // 真跑（仅 Windows + 有 powershell 时）
  const isWin = process.platform === 'win32'
  const hasPs = isWin && spawnSync('powershell.exe', ['-NoProfile', '-Command', 'exit 0'], { timeout: 20000 }).status === 0
  if (!hasPs || !W) {
    console.log('  · 跳过真机部分（非 Windows 或无 powershell.exe）')
  } else {
    const run = (cmd, input) => spawnSync('cmd.exe', ['/c', cmd], { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024, input: input })
    // 两种根写法：短路径（直接用 env TMP —— 它在本机就是 C:\Users\ADMINI~1\… 这种 8.3 形态）
    // 与长路径（homedir 展开），后者用来防「新写法只在长路径下成立」的假修。
    const makeTree = (dir) => {
      mkdirSync(join(dir, '子目录'), { recursive: true })
      writeFileSync(join(dir, 'a.txt'), 'x')
      writeFileSync(join(dir, '子目录', 'b.txt'), 'y')
    }
    const shortRoot = mkdtempSync(join(tmpdir(), 'rssh-rel-short-'))
    const longRoot = mkdtempSync(join(homedir(), 'AppData', 'Local', 'Temp', 'rssh-rel-long-'))
    try {
      makeTree(shortRoot); makeTree(longRoot)
      const differ = shortRoot !== longRoot
      const cases = [
        { name: '长路径根', root: longRoot },
        { name: differ ? '8.3 短路径根' : '短路径根（与长路径同形，跳过对比）', root: shortRoot, skipPrefixCheck: !differ }
      ]
      for (const c of cases) {
        const r = run(W.winGlobScript(c.root, '*.txt', { relative: true, max: 100 }))
        const lines = String(r.stdout || '').split(/\r?\n/).filter(Boolean)
        check(lines.indexOf('a.txt') >= 0, 'G3a ' + c.name + '：顶层文件是裸文件名（' + lines.join(',') + '）')
        check(lines.indexOf('子目录/b.txt') >= 0, 'G3b ' + c.name + '：嵌套文件是 子目录/b.txt（无垃圾前缀）')
        if (!c.skipPrefixCheck) {
          check(!lines.some((l) => l.indexOf('short-') >= 0), 'G3c ' + c.name + '：输出里没有根名残留（旧写法会留）')
        }
      }
      const ri = run(W.winRefIndexScript(shortRoot))
      const rlines = String(ri.stdout || '').split(/\r?\n/).filter(Boolean)
      check(rlines.some((l) => l === 'f\ta.txt'), 'G4a @ 引用索引：f<TAB>a.txt')
      check(rlines.some((l) => l === 'd\t子目录'), 'G4b @ 引用索引：d<TAB>子目录')
      check(rlines.some((l) => l === 'f\t子目录/b.txt'), 'G4c @ 引用索引：嵌套条目无垃圾前缀')
    } finally {
      rmSync(shortRoot, { recursive: true, force: true })
      rmSync(longRoot, { recursive: true, force: true })
    }

    // 真 PowerShell 上跑「按声明长度读」的写入脚本：覆盖 + 追加，字节逐一对得上
    console.log('H. 真 PowerShell：stdin 按声明长度读（不等 EOF）')
    const sbReal = sandbox(src)
    const target = join(sandboxTmp, '真实 写入.bin')
    const part1 = randomBytes(70000); const part2 = randomBytes(5000)      // 都在单次上限内
    const b1 = part1.toString('base64'); const b2 = part2.toString('base64')
    const w1 = run(sbReal.winWriteFullScript(target, b1.length), b1)
    check(w1.status === 0 && String(w1.stderr || '').trim() === '', 'H1 覆盖写：exit 0，stderr 无输出（' + String(w1.stderr || '').trim().slice(0, 120) + '）')
    check(existsSync(target) && readFileSync(target).equals(part1), 'H2 覆盖写：落盘字节与原内容逐字节相同')
    const w2 = run(sbReal.winWriteAppendScript(target, b2.length), b2)
    check(w2.status === 0 && readFileSync(target).equals(Buffer.concat([part1, part2])), 'H3 追加写：接在原内容之后，拼起来逐字节相同')
    const w3 = run(sbReal.winWriteFullScript(target, b1.length + 1000), b1)   // 声明的比实际送的多：必须明确报错
    check(w3.status !== 0 && /stdin closed early: got \d+ of \d+ bytes/.test(String(w3.stderr || '')), 'H4 声明 1000 字节却没送到 → 明确报错（不写出半截文件当成功）')
    const truncated = readFileSync(target)
    check(w3.status !== 0 && truncated.equals(Buffer.concat([part1, part2])), 'H5 报错时文件没被改坏（还是上一步的完整内容）')
  }
}

rmSync(sandboxTmp, { recursive: true, force: true })
console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
