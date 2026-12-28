/**
 * issue #52 —— 池化 SSH 会话写 stdin 的异步 EPIPE 不能带崩宿主。
 *
 * 背景（AsterNighT 真机三次崩溃 + 堆栈定位）：CommandSession 只监听了 stdout 的 end/error，
 * 没监听 stdin 的 error。一条命令完成后 `_check() → _next()` 为下一条命令写 stdin；
 * 若此时 ssh 子进程已死（断网/远端重启/被杀），`Writable.write()` 不抛同步异常，
 * 而是在下一个 tick 以 `'error'`（EPIPE）事件送达——没有任何人接，就成了
 * `fatal uncaught exception`，整个 DSH host 退出。
 *
 * 修复（与报告者建议一致）：
 *   1. 建连时给 stdin 注册 error 监听 → 走既有 onEnd()（拒绝当前与排队命令，诊断进 errBuf）；
 *   2. `_next()` 写前守卫 stdin（存在 / 未 destroyed / 未 writableEnded），
 *      已关闭时本条与队列按断连失败，交给既有重连逻辑（exec → connect → _doConnect）。
 *
 * 分段：
 *   A. 正常命令往返不回归（真实 Writable 作 stdin）。
 *   B. 第一条完成后 ssh 死亡 → 下一条命令的写入触发异步 EPIPE：
 *      无未捕获异常；当前命令与队列按「ssh 会话已关闭」拒绝。
 *   C. 写守卫：alive 仍为 true 但 stdin 已 destroyed → exec 拒绝、handle 清理、无未捕获；
 *      随后再次 exec 能重连（第二次 spawn）并成功。
 *   D. 变异负向控制：把源码里的 stdin error 监听删掉后，B 场景必须真的产生
 *      uncaughtException（证明测试真的踩在修复点上，而不是空转）。
 */
import { Writable } from 'node:stream'
import fs from 'node:fs'
import { EventEmitter } from 'node:events'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const originalSrc = fs.readFileSync(ROOT + '/lib/index.js', 'utf8')
let passed = 0
let failed = 0
function check(cond, label) {
  if (cond) { passed++; console.log('    ✓ ' + label) }
  else { failed++; console.log('    ✗ FAIL: ' + label) }
}
function grab(text, marker) {
  const start = text.indexOf(marker)
  if (start < 0) throw new Error('源码里找不到: ' + marker)
  let depth = 0
  let i = text.indexOf('{', start)
  const from = i
  for (; i < text.length; i++) {
    const c = text[i]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) break }
  }
  return text.slice(start, i + 1)
}
function loadSession(src) {
  const code = grab(src, 'class CommandSession')
  const factory = new Function('sshArgv', 'stripPqBanner', 'SESSION_MAX_STDOUT',
    code + '\nreturn { CommandSession };')
  return factory(
    () => ({ argv: ['ssh'], env: {} }),
    (t) => t,
    8 * 1024 * 1024
  ).CommandSession
}

/**
 * 造一个「真实 Writable」的 stdin：
 *  - dieOnWriteAt = n 时，第 n 次 write() 会在 next tick 以 EPIPE 销毁流（异步错误，模拟 ssh 已死）；
 *  - dieImmediately = true 时，流创建即已 destroyed（模拟 terminate 后、onEnd 送达前）。
 */
function makeStdin({ dieOnWriteAt = 0, dieImmediately = false } = {}) {
  const rec = { writes: [] }
  const w = new Writable({
    write(chunk, enc, cb) { rec.writes.push(String(chunk)); cb() },
  })
  if (dieImmediately) w.destroy()
  const origWrite = w.write.bind(w)
  let n = 0
  w.write = (chunk) => {
    n++
    if (n === dieOnWriteAt && dieOnWriteAt > 0) {
      const e = new Error('write EPIPE')
      e.code = 'EPIPE'
      process.nextTick(() => w.destroy(e))
      return false
    }
    return origWrite(chunk)
  }
  return { w, rec }
}

function makeSubprocess(stdinOpt) {
  const rec = { spawned: 0, terminated: 0 }
  const subprocess = {
    spawn() {
      rec.spawned++
      const { w } = stdinOpt
      const handle = {
        stdin: w,
        stdout: new EventEmitter(),
        stderr: new EventEmitter(),
        done: new Promise(() => {}),
        terminate() { rec.terminated++; try { w.destroy() } catch (e) {} },
      }
      rec.handle = handle
      return handle
    },
  }
  return { subprocess, rec }
}

/** 跑一段异步场景并把期间的 uncaughtException 收集起来（未修复的代码在这里现形）。 */
async function withUncaughtCapture(fn) {
  const uncaught = []
  const onErr = (e) => { uncaught.push(e) }
  process.on('uncaughtException', onErr)
  try { await fn() } finally { process.off('uncaughtException', onErr) }
  return uncaught
}

/** 完整往返：emit 探针输出（剥 PID）→ 命令输出 → 哨兵。 */
function completeCommand(handle, session, output) {
  handle.stdout.emit('data', 'hi\n')
  handle.stdout.emit('data', session.sentinel + '0\n')
}

// 给真实 Writable 一点时间把异步 error 事件送出去
const settle = () => new Promise((r) => setTimeout(r, 20))

let uncaughtAll = 0

console.log('A. 正常命令往返（真实 Writable 作 stdin，不回归）')
{
  const stdin = makeStdin()
  const { subprocess, rec } = makeSubprocess(stdin)
  const CommandSession = loadSession(originalSrc)
  const s = new CommandSession(subprocess, { id: 'p1' })
  const uncaught = await withUncaughtCapture(async () => {
    await s.connect()
    const p = s.exec('echo hi')
    settle().then(() => completeCommand(rec.handle, s))
    const r = await p
    check(r.stdout === 'hi\n' && r.exitCode === 0, 'A1 普通命令解析不受影响')
  })
  check(uncaught.length === 0, 'A2 无未捕获异常')
  uncaughtAll += uncaught.length
}

console.log('B. 命令完成后 ssh 死亡：下一条命令的写入触发异步 EPIPE（修复点）')
{
  // dieOnWriteAt=3：第 1 次写探针、第 2 次写命令一（正常）、第 3 次写命令二时流死亡（异步 EPIPE）
  const stdin = makeStdin({ dieOnWriteAt: 3 })
  const { subprocess, rec } = makeSubprocess(stdin)
  const CommandSession = loadSession(originalSrc)
  const s = new CommandSession(subprocess, { id: 'p1' })
  const uncaught = await withUncaughtCapture(async () => {
    await s.connect()
    const p1 = s.exec('echo hi')
    settle().then(() => completeCommand(rec.handle, s))
    const r1 = await p1
    check(r1.stdout === 'hi\n' && r1.exitCode === 0, 'B0 第一条命令正常完成（死亡发生在完成后）')
    // 第一条完成后立刻排队两条：_next 会把第一条写进已死的管道（next tick EPIPE）
    const p2 = s.exec('echo second')
    const p3 = s.exec('echo third')
    const results = await Promise.allSettled([p2, p3])
    check(results[0].status === 'rejected' && /ssh 会话已关闭/.test(String(results[0].reason && results[0].reason.message)),
      'B1 当前命令按「ssh 会话已关闭」拒绝（实际: ' + String(results[0].reason && results[0].reason.message).slice(0, 60) + '）')
    check(results[1].status === 'rejected' && /ssh 会话已关闭/.test(String(results[1].reason && results[1].reason.message)),
      'B2 排队命令同样被拒绝')
    check(s.alive === false, 'B3 会话标记为死亡（下次 exec 自动重连）')
    await settle()
  })
  check(uncaught.length === 0, 'B4 无 uncaughtException（宿主不会退出）——未修复的 main 在这里稳定崩溃')
  uncaughtAll += uncaught.length
}

console.log('C. 写守卫：alive 仍为 true 但 stdin 已 destroyed → 干净失败并可重连')
{
  const firstStdin = makeStdin({ dieImmediately: true })
  const secondStdin = makeStdin()
  const rec = { spawned: 0, terminated: 0 }
  let call = 0
  const subprocess = { spawn() { call++; rec.spawned = call; rec.terminated += 0; const { w } = call === 1 ? firstStdin : secondStdin; const handle = { stdin: w, stdout: new EventEmitter(), stderr: new EventEmitter(), done: new Promise(() => {}), terminate() { rec.terminated++; try { w.destroy() } catch (e) {} } }; rec.handle = handle; return handle } }
  const CommandSession = loadSession(originalSrc)
  const s = new CommandSession(subprocess, { id: 'p1' })
  const uncaught = await withUncaughtCapture(async () => {
    // 第一条把探针写进已销毁的 stdin（sync 失败被旧 catch 吞掉）→ alive 仍 true
    const p1 = s.exec('echo hi')
    const r1 = await Promise.allSettled([p1])
    check(r1[0].status === 'rejected', 'C1 死管道上的命令被拒绝而非挂起')
    check(s.handle === null || rec.terminated >= 1, 'C2 handle 已清理（terminate 过或置空）')
    // 重连：第二次 spawn，命令成功
    const p2 = s.exec('echo again')
    settle().then(() => completeCommand(rec.handle, s))
    const r2 = await p2
    check(r2.stdout === 'hi\n' && r2.exitCode === 0, 'C3 再次 exec 自动重连并成功')
    check(rec.spawned === 2, 'C4 确实发生了第二次 spawn（重连）')
  })
  check(uncaught.length === 0, 'C5 无未捕获异常')
  uncaughtAll += uncaught.length
}

console.log('D. 变异负向控制：删掉 stdin error 监听后，B 场景必须真的崩溃')
{
  const mutated = originalSrc.replace(/h\.stdin\.on\("error"[\s\S]*?\}\);/, '')
  check(mutated !== originalSrc && !mutated.includes('h.stdin.on("error"'), 'D1 变异确实移除了 stdin error 监听（注入先验证）')
  const stdin = makeStdin({ dieOnWriteAt: 3 })
  const { subprocess, rec } = makeSubprocess(stdin)
  const CommandSession = loadSession(mutated)
  const s = new CommandSession(subprocess, { id: 'p1' })
  const uncaught = await withUncaughtCapture(async () => {
    await s.connect().catch(() => {})
    const p1 = s.exec('echo hi')
    settle().then(() => completeCommand(rec.handle, s))
    await p1.catch(() => {})
    s.exec('echo second').catch(() => {})
    await settle()
  })
  check(uncaught.length > 0 && /EPIPE|error/i.test(String(uncaught[0] && (uncaught[0].message || uncaught[0]))),
    'D2 未修复代码稳定产生 uncaughtException（EPIPE）——证明测试踩在修复点上')
}

console.log('E. 源码接线（两道防线都在）')
{
  check(originalSrc.includes('h.stdin.on("error"'), 'E1 建连时注册了 stdin error 监听')
  check(/const stdin = this\.handle && this\.handle\.stdin;\s*\n\s*if \(!stdin \|\| stdin\.destroyed \|\| stdin\.writableEnded\)/.test(originalSrc),
    'E2 _next 写前守卫存在（存在性 / destroyed / writableEnded）')
}

console.log('\n结果: ' + passed + ' 通过, ' + failed + ' 失败')
process.exit(failed ? 1 : 0)
