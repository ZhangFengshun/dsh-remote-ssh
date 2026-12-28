/**
 * CommandSession stdin 异步错误：ssh 子进程退出后写 stdin 会得到 EPIPE。
 * 该错误由 Writable 异步发出，_next() 外层 try/catch 捕不到；没有 error 监听时
 * 会成为 uncaughtException，直接终止整个 DSH host。
 *
 * 覆盖：正常命令、_check() → _next() 写下一命令时 EPIPE、当前/排队命令拒绝、
 * 重连、destroyed stdin 写前守卫，以及守卫后的新会话。
 */
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const src = fs.readFileSync(ROOT + '/lib/index.js', 'utf8')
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
const tick = () => new Promise((resolve) => setImmediate(resolve))

const { CommandSession } = new Function('sshArgv', 'stripPqBanner', 'SESSION_MAX_STDOUT',
  grab(src, 'class CommandSession') + '\nreturn { CommandSession };')(
  () => ({ argv: ['ssh'], env: {} }), (t) => t, 8 * 1024 * 1024)

function makeHarness() {
  const children = []
  const subprocess = {
    spawn() {
      const child = {
        dead: false,
        terminated: 0,
        writes: [],
        stdout: new EventEmitter(),
        stderr: new EventEmitter(),
        done: new Promise(() => {}),
        terminate() { this.terminated++ }
      }
      child.stdin = new Writable({
        write(chunk, _encoding, callback) {
          child.writes.push(String(chunk))
          if (child.dead) {
            const error = new Error('write EPIPE')
            error.code = 'EPIPE'
            callback(error)
          } else callback()
        }
      })
      children.push(child)
      return child
    }
  }
  return { children, subprocess }
}

console.log('A. 正常池化命令（回归基线）')
const { children, subprocess } = makeHarness()
const s = new CommandSession(subprocess, { id: 'p1' })
{
  const pending = s.exec('echo hi')
  await tick()
  children[0].stdout.emit('data', '\u0002RSSHPID4242\u0002\n')
  children[0].stdout.emit('data', 'hi\n' + s.sentinel + '0\n')
  const result = await pending
  check(result.exitCode === 0 && result.stdout === 'hi\n', 'A1 正常命令仍按哨兵 resolve')
  check(children.length === 1 && children[0].writes.length >= 2, 'A2 PID 探针和用户命令写入同一连接')
}

console.log('B. _check() → _next() 写下一命令时 stdin EPIPE')
{
  const first = s.exec('echo first')
  const second = s.exec('echo second')
  await tick()
  children[0].dead = true
  // 第一条命令完成，_check() 立刻为第二条命令写 stdin；此时 ssh 已死。
  children[0].stdout.emit('data', 'first\n' + s.sentinel + '0\n')
  const firstResult = await first
  check(firstResult.exitCode === 0 && firstResult.stdout === 'first\n', 'B1 已完成的命令保留原结果')
  await assert.rejects(second, /EPIPE|ssh 会话已关闭/)
  check(true, 'B2 下一命令的异步 EPIPE 变成 Promise rejection，而非 uncaughtException')
  await tick()
  check(s.alive === false && s.current === null && s.queue.length === 0, 'B3 失败会话失效，当前/排队命令均已清理')
  check(children[0].terminated === 1, 'B4 stdin 错误终止旧 ssh 子进程')
  check(s.errBuf.includes('write EPIPE'), 'B5 关闭诊断保留 EPIPE 原因')
}

console.log('C. EPIPE 后重建会话')
{
  const pending = s.exec('echo reconnected')
  await tick()
  check(children.length === 2, 'C1 后续 exec 建立新的 ssh 子进程')
  children[1].stdout.emit('data', 'reconnected\n' + s.sentinel + '0\n')
  const result = await pending
  check(result.exitCode === 0 && result.stdout === 'reconnected\n', 'C2 重连后的命令正常完成')
}

console.log('D. destroyed stdin 写前守卫')
{
  children[1].stdin.destroy()
  const pending = s.exec('echo destroyed')
  await assert.rejects(pending, /ssh 会话已关闭/)
  check(true, 'D1 已销毁 stdin 不再写入，直接拒绝命令')
  check(s.alive === false && s.current === null && s.queue.length === 0, 'D2 守卫使会话失效并清空待办')
}

console.log('E. 守卫后的新 CommandSession 仍可用')
{
  const s2 = new CommandSession(subprocess, { id: 'p1' })
  const pending = s2.exec('echo fresh')
  await tick()
  check(children.length === 3, 'E1 新会话创建新连接')
  children[2].stdout.emit('data', 'fresh\n' + s2.sentinel + '0\n')
  const result = await pending
  check(result.exitCode === 0 && result.stdout === 'fresh\n', 'E2 新会话命令正常完成')
  s2.close()
}
s.close()

console.log('')
console.log('  结果: ' + passed + ' 通过, ' + failed + ' 失败')
if (failed > 0) process.exitCode = 1
