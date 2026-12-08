/**
 * PR #45（Windows 远程支持）的补充回归：review 时发现三处漏改的调用点。
 *
 * 1. 侧边栏编辑器保存（`/remote-ssh/write` 那条 self-save 分支）仍在拼 `base64 -d >`，
 *    而 `remoteWriteFile` 早已分流 —— 结果是「文件面板能读、保存失败」；
 * 2. 流式上传 `streamRemoteUpload` 仍在拼 `cat > target`，Windows 远端（cmd.exe）没有 cat；
 * 3. `remoteMtimeInfo` 仍是 POSIX `stat -c'%s %Y'`，写完之后读不到 mtime（保存返回 mtimeMs=0）。
 *
 * 三处都按 PR 既有做法分流：PowerShell -EncodedCommand + 与 POSIX 同构的 `__DSH_ST__` 帧。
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

/** 假 SSH 出口：按需返回预设 stdout，并记录拿到的命令。 */
function sandbox(reply) {
  const calls = []
  const code = [
    winBlock(src),
    grab(src, 'function profileKey'),
    'const MAX_BYTES = ' + 4 * 1024 * 1024 + ';',
    'const DSH_ST_MARK = "__DSH_ST__";',
    'const shellQuote = (s) => "\'" + String(s).replace(/\'/g, "\'\\\\\'\'") + "\'";',
    'const shellQuotePath = (s) => { const t = String(s); if (t === "~") return "~"; if (t.indexOf("~/") === 0) return "~/" + shellQuote(t.slice(2)); return shellQuote(t); };',
    grab(src, 'function sanitizeErrLine'),
    grab(src, 'function parseStatFrame'),
    'const syncErrText = (e) => String(e && e.message ? e.message : e);',
    'async function runRemote(subprocess, p, cmd, stdinData, maxBytes, extraOpts, timeoutMs) { return { ok: true, stdout: "__DSH_PROBE__Windows_NT__", stderr: "", exitCode: 0 }; }',
    grab(src, 'async function remoteMtimeInfo'),
    'return { remoteMtimeInfo, isWinRemote, setWinRemoteSubprocess, winUploadScript, winStatReadScript, calls: __calls };'
  ].join('\n')
  const fs = new Function('__calls', 'runner', code)
  const runner = async (p, cmd) => { calls.push(String(cmd)); return reply(cmd) }
  const sb = fs(calls, runner)
  sb.setWinRemoteSubprocess({ spawn() {}, kill() {} })
  sb.calls = calls
  return sb
}

const OK = (stdout) => ({ ok: true, exitCode: 0, stdout: stdout, stderr: '', truncated: false })

// ───────────────── A. 流式上传：PS 逐块读写，不再依赖 cat ─────────────────
{
  console.log('A. 流式上传（对应 cat > target）')
  const sb = sandbox(() => OK(''))
  const cmd = sb.winUploadScript(String.raw`C:\work\it's here\报告 1.txt`)
  check(/^-NoProfile/.test(cmd) === false && cmd.indexOf('powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ') === 0,
    '整条命令行是 powershell -EncodedCommand（不含引号/代码页问题）')
  const script = decode(cmd)
  check(script.indexOf('[Console]::OpenStandardInput()') >= 0, '脚本从 stdin 读原始字节（不是 base64）')
  check(/\[IO\.File\]::Open\([^)]*\[IO\.FileMode\]::Create/.test(script), 'FileStream + FileMode::Create 覆盖写')
  check(/while\(\(\$n=\$si\.Read/.test(script) && script.indexOf('81920') >= 0, '按 81920 字节分块循环（恒定内存，不整份缓存）')
  check(script.indexOf("C:\\work\\it''s here\\报告 1.txt") >= 0, "路径按 PS 单引号字面量转义（' 翻倍）")
  check(/\$fs\.Close\(\)/.test(script) && /exit 0/.test(script), 'finally 里关流、成功 exit 0')
  check(/__dshe \$_.Exception\.Message; exit 1/.test(script), '失败把异常写到 stderr（不是静默 exit 1）')
}

// ───────────────── B. remoteMtimeInfo：Windows 走 stat 帧 ─────────────────
{
  console.log('B. remoteMtimeInfo 在 Windows 远程上返回同一份 stamp')
  const P = { id: 'p1', host: 'h', user: 'u' }
  const rec = (sb, out) => async (p, cmd) => { sb.calls.push(String(cmd)); return out }

  const sb = sandbox(() => OK(''))
  const r = await sb.remoteMtimeInfo(rec(sb, OK('__DSH_ST__1234:1767000000\n')), P, String.raw`C:\work\a.txt`)
  check(sb.calls.length === 1, '只发一条命令（探测已缓存，不再多一个 RTT）')
  check(sb.calls[0].indexOf('-EncodedCommand') > 0, '命令走 PowerShell 通道')
  check(sb.calls[0].indexOf('stat -c') < 0, '负向控制：不再拼 POSIX stat')
  check(r.ok && r.exists && r.stamp === '1234:1767000000', 'stamp 与 POSIX 分支同形（size:mtime）')

  const sbErr = sandbox(() => OK(''))
  const rErr = await sbErr.remoteMtimeInfo(rec(sbErr, OK('__DSH_ST__ERR:no such file\n')), P, String.raw`C:\work\gone.txt`)
  check(rErr.ok && rErr.exists === false, 'ERR 帧 → 存在但读不到（exists=false，不冒充"状态未知"）')

  const sbNO = sandbox(() => OK(''))
  const rNo = await sbNO.remoteMtimeInfo(rec(sbNO, { ok: false, exitCode: 1, stdout: '', stderr: 'boom' }), P, String.raw`C:\work\x`)
  check(rNo.ok === false && rNo.exists === false, '命令失败 → 状态未知（护栏里按 unknown 处理，不当成被改过）')

  // POSIX 分支的对照：同一条路径仍按 `stat -c'%s %Y'` 解析（负向控制）
  const sbPosix = sandbox(() => OK(''))
  sbPosix.setWinRemoteSubprocess(null)
  const rPosix = await sbPosix.remoteMtimeInfo(rec(sbPosix, OK('42 1767000001\n')), P, '/tmp/a.txt')
  check(sbPosix.calls[0].indexOf("stat -c'%s %Y'") >= 0, 'POSIX 远端仍走 stat -c（没被 Windows 分支顶掉）')
  check(rPosix.ok && rPosix.stamp === '42:1767000001', 'POSIX stamp 解析不变')
}

// ───────────────── C. 两处调用点真的分流了 ─────────────────
{
  console.log('C. 保存与上传两处调用点（源码形状）')
  const saveBlock = src.slice(src.indexOf('const bytes = encodeRemoteText(content, fmt);'), src.indexOf('if (!wr || !wr.ok)'))
  check(/winWriteFullScript\(remotePath\)/.test(saveBlock), '侧边栏保存：Windows 走 winWriteFullScript（base64 → WriteAllBytes）')
  check(/"base64 -d > " \+ shellQuotePath\(remotePath\)/.test(saveBlock), 'POSIX 分支保持原样（负向控制：没被整段替换掉）')

  const upBlock = src.slice(src.indexOf('async function streamRemoteUpload'), src.indexOf('let size = 0;'))
  check(/winUploadScript\(target\)/.test(upBlock), '流式上传：Windows 走 winUploadScript')
  check(/"cat > " \+ shellQuotePath\(target\)/.test(upBlock), 'POSIX 分支保持原样')

  const mtBlock = src.slice(src.indexOf('async function remoteMtimeInfo'), src.indexOf('function freshnessVerdict'))
  check(/winStatReadScript\(remotePath, "stat"\)/.test(mtBlock), 'remoteMtimeInfo：Windows 走 stat 帧')
  check(/parseStatFrame\(out\)/.test(mtBlock), '帧解析复用 parseStatFrame（不另写一套）')
}

// ───────────────── D. 变异控制：把分流删掉，上面的断言必须失配 ─────────────────
{
  console.log('D. 变异控制')
  const noSave = src.replace('(await isWinRemote(profile)) ? winWriteFullScript(remotePath)\n          : "base64 -d > " + shellQuotePath(remotePath)', '"base64 -d > " + shellQuotePath(remotePath)')
  check(noSave !== src && !/winWriteFullScript\(remotePath\)/.test(noSave.slice(noSave.indexOf('const bytes = encodeRemoteText'), noSave.indexOf('if (!wr || !wr.ok)'))),
    '删掉保存分流 → C 段失配')

  const noUp = src.replace('(await isWinRemote(profile)) ? winUploadScript(target)\n        : "cat > " + shellQuotePath(target)', '"cat > " + shellQuotePath(target)')
  check(noUp !== src && !/winUploadScript\(target\)/.test(noUp), '删掉上传分流 → C 段失配')

  const noMtime = src.replace('win ? winStatReadScript(remotePath, "stat")\n      : "stat -c\'%s %Y\' " + shellQuotePath(remotePath)', '"stat -c\'%s %Y\' " + shellQuotePath(remotePath)')
  check(noMtime !== src, '变异点存在（remoteMtimeInfo 的分流能删到）')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
