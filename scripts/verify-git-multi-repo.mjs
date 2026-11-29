#!/usr/bin/env node
/**
 * 真机验证：远程多仓库发现（issue #40）。
 *
 * 场景：工作区根**不是** git 仓库，下面平铺两个独立仓库 —— 旧版 `git.status` 只能回
 * `isRepo:false`（无 repositories、无仓库选择器）；新版应在一次扫描后列出子仓库，
 * 且选中第二个仓库时后续 git 命令确实落在该仓库上。
 *
 * 用**插件里真实的函数**（切片）跑在真实 ssh 会话上，不重写逻辑。
 *
 * 用法（不要把真实主机写进仓库）：
 *   node scripts/verify-git-multi-repo.mjs --host <host> --user <user> --key <path> [--port 22]
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'

const argv = process.argv.slice(2)
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d }
const HOST = arg('host'), USER = arg('user'), KEY = arg('key'), PORT = arg('port', '22')
if (!HOST || !USER || !KEY) {
  console.error('用法: node scripts/verify-git-multi-repo.mjs --host <host> --user <user> --key <path> [--port 22]')
  process.exit(2)
}
const SSH = process.env.DSH_REMOTE_SSH_VERIFY_SSH || (process.platform === 'win32'
  ? 'C:\\Windows\\System32\\OpenSSH\\ssh.exe'
  : 'ssh')
const SSH_ARGS = ['-i', KEY, '-p', String(PORT), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new',
  '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=30', '-o', 'ClearAllForwardings=yes', '-o', 'Compression=yes']

let pass = 0, fail = 0
const check = (c, l) => { if (c) { pass++; console.log('  ✓ ' + l) } else { fail++; console.log('  ✗ FAIL: ' + l) } }

class Channel {
  constructor() { this.seq = 0; this.buf = ''; this.waiters = []; this.closed = false; this.markerSeen = 0 }
  async connect() {
    this.proc = spawn(SSH, [...SSH_ARGS, '-T', USER + '@' + HOST, 'bash'], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc.stdout.on('data', (c) => { this.buf += c.toString('utf8'); this.markerSeen += (c.toString('utf8').match(new RegExp('__DSHMULTIREPO', 'g')) || []).length; this.pump() })
    this.proc.stderr.on('data', () => {})
    this.proc.on('close', () => { this.closed = true })
    await this.send('true')
  }
  pump() {
    while (this.waiters.length) {
      const w = this.waiters[0]
      const idx = this.buf.indexOf(w.marker)
      if (idx < 0) return
      const payload = this.buf.slice(0, idx)
      this.buf = this.buf.slice(idx + w.marker.length)
      if (this.buf.startsWith('\r\n')) this.buf = this.buf.slice(2)
      else if (this.buf.startsWith('\n')) this.buf = this.buf.slice(1)
      this.waiters.shift()
      w.resolve(payload)
    }
  }
  send(cmd) {
    const marker = '__DSHMULTIREPO' + (++this.seq) + '__'
    const t0 = Date.now()
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(new Error('closed'))
      const timer = setTimeout(() => reject(new Error('timeout: ' + cmd.slice(0, 50) + ' | markerSeen=' + this.markerSeen + ' waiters=' + this.waiters.length)), 60000)
      this.waiters.push({ marker, resolve: (p) => { clearTimeout(timer); resolve({ payload: p, ms: Date.now() - t0 }) } })
      this.proc.stdin.write(cmd + '\necho ' + marker + '\n')
    })
  }
  close() { try { this.proc.stdin.end() } catch (e) {} try { this.proc.kill() } catch (e) {} }
}

// 用插件真实函数：buildRepoScanCommand / parseRepoScanOutput
const src = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
function grab(name) {
  const start = src.indexOf(name)
  if (start < 0) throw new Error('源码里找不到: ' + name)
  const declStart = src.lastIndexOf('\n', start)
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') { depth--; if (depth === 0) break } }
  return src.slice(declStart + 1, i + 1)
}
const disco = (() => {
  const a = src.indexOf('const GIT_DISCOVERY_MAX_DEPTH')
  const b = src.indexOf('async function gitStatusRemote')
  return src.slice(a, b)
})()
const sb = new Function([
  disco,
  grab('function shellQuote'),
  grab('function shellQuotePath'),
  grab('function normalizeCachePath'),
  'return { buildRepoScanCommand, parseRepoScanOutput };'
].join('\n'))()

const ch = new Channel()
await ch.connect()

// 准备：父目录 + 两个仓库 + 一个非仓库子目录 + 一个 . 开头目录（应被跳过）
const HOME = String((await ch.send('printf %s "$HOME"')).payload).trim()
const base = HOME + '/.dsh-issue40-verify'
// 建 fixture：父目录 + 两个真仓库 + 一个非仓库目录 + 一个 . 开头仓库
await ch.send('rm -rf ' + base + '; mkdir -p ' + base + '/sub-a ' + base + '/sub-b ' + base + '/plain ' + base + '/.hidden-repo; true')
await ch.send('cd ' + base + '/sub-a && git init -q . >/dev/null 2>&1; true')
await ch.send('cd ' + base + '/sub-b && git init -q . >/dev/null 2>&1; true')
await ch.send('cd ' + base + '/.hidden-repo && git init -q . >/dev/null 2>&1; true')
  // 注意：不能把多个目录塞进一个 JSON.stringify（那会变成单引号包围整串，ls 只收到一个路径）；
  // 也不能用 `| wc -l`（远端 bash 对提前关闭的管道会 SIGPIPE，2026-11-26 两次踩到）。
  const fixture = await ch.send('ls -d ' + [base + '/sub-a/.git', base + '/sub-b/.git', base + '/.hidden-repo/.git'].map(function (x) { return JSON.stringify(x) }).join(' ') + ' 2>/dev/null; true')
  const fixtureCount = String(fixture.payload).split('\n').filter(function (l) { return l.indexOf('.git') >= 0 }).length
  console.log('  fixture 仓库数 = ' + fixtureCount + '（期望 3）')

const ROOT = base

// 1) 扫描命令：父目录不是仓库，但能发现两个子仓库
const scan = await ch.send(sb.buildRepoScanCommand(ROOT))
const roots = sb.parseRepoScanOutput(scan.payload)
console.log('  扫描结果 = ' + JSON.stringify(roots) + '（' + scan.ms + 'ms）')
check(roots.length === 2, '1 发现 2 个仓库（实际 ' + roots.length + '）')
check(roots.indexOf('sub-a') >= 0 && roots.indexOf('sub-b') >= 0, '2 两个都是真实存在的仓库')
check(roots.indexOf('.hidden-repo') < 0, '3 跳过 . 开头的目录（与上游同口径）')
check(roots.indexOf('plain') < 0, '4 非仓库目录不误报')
check(scan.payload.indexOf('NOTREPO') < 0, '5 有仓库时输出里不含 NOTREPO')

// 2) 无仓库的父目录 → NOTREPO（不是 500，也不是误报）
const emptyDir = HOME + '/.dsh-issue40-empty'
await ch.send('rm -rf ' + emptyDir + '; mkdir -p ' + emptyDir + '/x ' + emptyDir + '/y; true')
const scan2 = await ch.send(sb.buildRepoScanCommand(emptyDir))
check(String(scan2.payload).trim() === 'NOTREPO', '6 没有仓库 → NOTREPO（(' + JSON.stringify(String(scan2.payload).trim()) + ')）')

// 3) 目录不存在 → NOTREPO（工作区被删时不能 500）
const scan3 = await ch.send(sb.buildRepoScanCommand(HOME + '/.dsh-issue40-missing'))
check(String(scan3.payload).trim() === 'NOTREPO', '7 目录不存在 → NOTREPO')

// 4) 选中第二个仓库后，git 确实落在该仓库上（等价 handler 里 selectedRemoteDirOf 的结果）
const gitA = await ch.send('git -C ' + JSON.stringify(ROOT + '/sub-a') + ' rev-parse --show-toplevel 2>/dev/null')
const gitB = await ch.send('git -C ' + JSON.stringify(ROOT + '/sub-b') + ' rev-parse --show-toplevel 2>/dev/null')
check(String(gitA.payload).trim() === ROOT + '/sub-a', '8 选中 sub-a → git 确实落在 sub-a（' + String(gitA.payload).trim() + '）')
check(String(gitB.payload).trim() === ROOT + '/sub-b', '9 选中 sub-b → git 确实落在 sub-b（' + String(gitB.payload).trim() + '）')

// 5) 深度：再嵌一层仓库也能发现，但不超过 4 层
await ch.send('mkdir -p ' + base + '/sub-a/nested && cd ' + base + '/sub-a/nested && git init -q . >/dev/null 2>&1; true')
const scan4 = await ch.send(sb.buildRepoScanCommand(ROOT))
const roots4 = sb.parseRepoScanOutput(scan4.payload)
check(roots4.some((r) => r === 'sub-a/nested'), '10 第 2 层的嵌套仓库也能发现（' + JSON.stringify(roots4) + '）')
check(roots4.indexOf('sub-a') >= 0 && roots4.indexOf('sub-b') >= 0, '11 嵌套仓库不影响同层仓库的发现')

await ch.send('rm -rf ' + base + ' ' + emptyDir)
ch.close()
console.log('')
console.log(fail ? '  结果: ' + fail + ' 项失败（' + pass + ' 项通过）' : '  结果: 全部通过（' + pass + ' 项）')
process.exit(fail ? 1 : 0)