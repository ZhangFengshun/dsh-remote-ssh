// 与其他宿主测试一样，截取实际注册和实现；只替换 DSH 服务和 SSH 边界。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const src = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
function section(start, end) {
  const i = src.indexOf(start), j = src.indexOf(end, i + 1)
  assert(i >= 0 && j > i, start)
  return src.slice(i, j)
}
let passed = 0
function check(condition, label) {
  assert.ok(condition, label)
  passed++
}
const tools = {}, calls = [], writes = [], observed = [], invalidated = []
const data = Buffer.from([0, 255, 13, 10, 1, 2, 3])
const hash = b => createHash('sha256').update(b).digest('hex')
const frame = b => `${b.length} ${hash(b)}\n${b.toString('base64')}`
const profile = { id: 'saved', authMethod: 'password' }
const policy = { mode: 'workspace-write', workspaceRoot: '/local', sessionId: 'test' }
const exec = { agent: { session: { id: 'test' } }, signal: new AbortController().signal }
let existing, intent, failWrite, win = false, reply = { ok: true, stdout: frame(data) }
const services = {
  workingDirectory: { ensure: async () => '/local' },
  sandboxPolicy: { resolve: ({ session }) => session === exec.agent.session ? policy : undefined },
  fs: {
    sandboxMode: 'danger-full-access',
    resolve: async (path, opts) => path.startsWith('/') ? path : opts.cwd + '/' + path,
    contains: (root, target) => target.startsWith(root + '/'),
    processPath: target => target,
    stat: async () => existing,
    readBytes: async (target, signal, max) => {
      assert.equal(max, 4 * 1024 * 1024)
      assert.equal(signal, exec.signal)
      if (target.endsWith('/large')) throw new Error('FS_TOO_LARGE')
      return data
    },
    writeBytes: async (...args) => {
      if (failWrite) throw new Error('FS_STALE_VERSION')
      writes.push(args)
      return { version: 'after' }
    }
  }
}
const env = {
  Buffer, createHash, setTimeout, clearTimeout, WIN_PROBE_TIMEOUT_MS: 1000,
  ctx: {
    get: key => services[key],
    waterfall: async (event, target, actor) => {
      assert.equal(event, 'fs/write-intent'); assert.equal(actor, exec)
      return intent
    },
    emit: (...args) => observed.push(args)
  },
  register: tool => { tools[tool.name] = tool },
  getProfile: id => id === profile.id ? profile : undefined,
  remoteContextFor: () => ({ profileId: profile.id, remotePath: '/project' }),
  isWinRemote: async () => win, wrapperDir: 'test', subprocess: {},
  runRemote: async (...args) => { calls.push(args); return reply },
  invalidateRemoteCaches: (p, path) => invalidated.push(path), freshnessForget: () => {}
}
runInNewContext([
  section('function shellQuote(s)', '/**\n * 只读 git'),
  section('function abortError(', 'const ProfileSchema ='),
  section('function textRender(', 'function execSchema('),
  section('function resolveRemotePath(', '\n  /**'),
  section('const TRANSFER_LIMIT =', 'function normExec('),
  section('  const transferParams =', '  // 同步：把远程工作区')
].join('\n'), env)

const args = { profileId: 'saved', localPath: 'logo.png', remotePath: '/tmp/logo.png' }
const upload = (changes, actor = exec) => tools.remote_ssh_upload.execute({ ...args, ...changes }, actor)
const download = (changes, actor = exec) => tools.remote_ssh_download.execute({ ...args, ...changes }, actor)
check((await upload()).bytes === data.length, 'upload returns byte count')
check(calls[0][1] === profile && calls[0][3] === data.toString('base64'), 'saved profile and exact input')
check(calls[0][6] === 120000 && calls[0][7] === exec.signal, 'timeout and signal')
check(invalidated[0] === args.remotePath, 'cache invalidation')
check((await download()).ok && writes[0][1].equals(data), 'binary download')
check(writes[0][0] === '/local/logo.png' && writes[0][2].kind === 'createIfAbsent', 'cwd and no overwrite')
check(writes[0][3] === exec.signal && writes[0][4] === policy, 'session policy, not backend default')
check(observed[0][0] === 'fs/observed' && observed[0][2].version === 'after' && observed[0][3] === exec, 'observed')
check((await upload({ profileId: undefined, remotePath: 'a.dat' })).ok && invalidated.at(-1) === '/project/a.dat', 'workspace')
const count = calls.length
check(!(await upload({ profileId: 'wrong' })).ok, 'no fallback to workspace')
check(!(await upload({ remotePath: 'relative' })).ok, 'explicit profile requires absolute path')
check(!(await download({ localPath: '/outside' })).ok && !(await upload({ localPath: '/outside' })).ok, 'outside workspace')
check(!(await upload({ localPath: '.remote-ssh.json' })).ok, 'plugin metadata')
const savedPolicy = services.sandboxPolicy
services.sandboxPolicy = undefined
check(!(await download()).ok, 'missing policy fails closed')
services.sandboxPolicy = savedPolicy
check((await upload({ localPath: 'large' })).error.includes('FS_TOO_LARGE'), 'size guard')
check(!(await upload({}, { ...exec, signal: AbortSignal.abort() })).ok, 'cancelled before I/O')
check(!(await download({}, { ...exec, host: {} })).ok, 'non-local host')
policy.mode = 'read-only'
check(!(await download()).ok && !(await upload()).ok, 'read-only')
policy.mode = 'workspace-write'
win = true
check(!(await upload()).ok, 'Windows remote not supported')
win = false
existing = { version: 'old' }
check(!(await download()).ok, 'no clobber')
intent = { kind: 'createIfAbsent' }
check(!(await download({ overwrite: true })).ok, 'unobserved destination')
check(calls.length === count, 'no transport on preflight refusal')
intent = { kind: 'replaceIfVersion', version: 'old' }
check((await download({ overwrite: true })).ok && writes.at(-1)[2] === intent, 'preserve write intent')
failWrite = true
check((await download({ overwrite: true })).error.includes('FS_STALE_VERSION') && observed.length === 2, 'stale version')
failWrite = false; intent = existing = undefined
for (const stdout of ['', frame(data).slice(0, -1), frame(data) + '!', frame(data).replace(hash(data), '0'.repeat(64)), '4194305 ' + hash(data) + '\n']) {
  reply = { ok: true, stdout }
  check(!(await download()).ok, 'invalid frame')
}
reply = { ok: true, stdout: frame(data), truncated: true }
check(!(await download()).ok && writes.length === 2, 'truncation never writes')
reply = { ok: false, error: 'timeout' }
const before = calls.length
check((await upload()).error.includes('timeout') && calls.length === before + 1 && invalidated.length === 3, 'no retry; invalidate after disconnect')
const controller = new AbortController()
const savedProbe = env.isWinRemote
env.isWinRemote = () => new Promise(() => setImmediate(() => controller.abort()))
check(!(await upload({}, { ...exec, signal: controller.signal })).ok && calls.length === before + 1, 'cancel during probe')
env.isWinRemote = savedProbe
reply = { ok: true, stdout: frame(Buffer.alloc(0)) }
check((await download()).bytes === 0, 'empty download')

// 真跑两端脚本；Windows CI 没有 WSL 时具名跳过。无需 SSH 服务、账号或网络。
const bash = input => spawnSync(process.platform === 'win32' ? 'wsl.exe' : 'bash',
  process.platform === 'win32' ? ['-e', 'bash', '-s'] : ['-s'], { input, encoding: 'utf8', timeout: 15000 })
if (bash('command -v sha256sum && base64 --version\n').status === 0) {
  const path = "./空 格'file.bin"
  const put = (b, overwrite) => env.transferCommand(path, true, overwrite, hash(b))
  const get = env.transferCommand(path, false, false)
  const test = bash([
    'set -eu', 'd=$(mktemp -d)', 'cd "$d"',
    `trap 'rm -f -- ./*.bin; rmdir -- "$d"' EXIT`,
    `printf %s ${data.toString('base64')} | ${put(data, false)}`,
    `if ${put(Buffer.alloc(0), false)} </dev/null; then exit 2; fi`,
    `if ${put(data, true)} </dev/null; then exit 3; fi`,
    get, 'echo', `${put(Buffer.alloc(0), true)} </dev/null`, get,
    'test -z "$(find . -name .dsh-transfer.\\*)"', ''
  ].join('\n'))
  check(test.status === 0, test.stderr)
  check(test.stdout === frame(data) + '\n' + frame(Buffer.alloc(0)), 'GNU round trip, no-clobber, cleanup and atomic replacement')
} else console.log('… 跳过：无 Bash / GNU coreutils（Windows 需要 WSL）')
console.log(`结果: ${passed} 通过, 0 失败`)
