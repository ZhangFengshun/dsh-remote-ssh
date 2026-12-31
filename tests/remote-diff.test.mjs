/**
 * `remote_ssh_diff`（issue #56）回归测试：只读列出「本地镜像有、远端没有」的文件。
 *
 * 背景：写回桥只包装 agent 的 write/edit；bash 在镜像目录产生的命令产物不会自动推到远端，
 * 交付物两端数量静默不一致。本工具提供只读自查清单，不推送、不删除、不写远端、不占用池化会话。
 *
 * 分段：A 真实远端命令 + 真实本地镜像树对照（含负向控制）；B 范围/排除/截断/失败路径；
 * C 工具注册、schema 与静态接线断言。
 */
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(join(root, 'lib', 'index.js'), 'utf8')

let pass = 0
let fail = 0
const check = (cond, label) => {
  if (cond) { pass++; console.log('  ✓ ' + label) }
  else { fail++; console.log('  ✗ FAIL: ' + label) }
}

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

// 抽出真实实现区（与 sync-safety.test.mjs 同一段常量 + helpers）
const constStart = src.indexOf('const SYNC_MAX_BYTES_DEFAULT')
const constEnd = src.indexOf('\n', src.indexOf('const MIRROR_README_SENTINEL')) + 1
const regionStart = src.indexOf('function syncErrText(')
const upIdx = src.indexOf('async function remoteSyncUp(')
const upSrc = grab(src, 'async function remoteSyncUp')
const regionEnd = upIdx >= 0 ? src.indexOf(upSrc, upIdx) + upSrc.length : -1
const diffSrc = grab(src, 'async function remoteMirrorOnlyDiff')
const diffRegion = src.slice(src.indexOf('/** 只读差异清单（issue #56）'), src.indexOf('/** 本地镜像 → 远端'))
const region = src.slice(constStart, constEnd) + '\n' +
  src.slice(src.indexOf('const SYNC_PAX_MIN_ARGS'), src.indexOf('\n', src.indexOf('const syncPaxCache')) + 1) + '\n' +
  grab(src, 'function resolveSyncPaxPref') + '\n' +
  src.slice(regionStart, regionEnd) + '\n' + diffRegion + '\n' +
  src.slice(src.indexOf('// ===== Windows 远程支持 ====='), src.indexOf('// ===== Windows 远程支持结束 ====='))

const realShellQuote = new Function('return ' + grab(src, 'function shellQuote'))()
const sshArgv = (p, cmd) => ({ argv: ['ssh', p.user + '@' + p.host, cmd] })
const fns = new Function(
  'process', 'readdir', 'readFile', 'existsSync', 'join', 'shellQuote', 'shellQuotePath', 'sshArgv',
  region + '\nreturn { remoteMirrorOnlyDiff: remoteMirrorOnlyDiff, SYNC_LIST_CAP: SYNC_LIST_CAP };'
)(process, (await import('node:fs/promises')).readdir, (await import('node:fs/promises')).readFile,
  (await import('node:fs')).existsSync, join, realShellQuote, (s) => "'" + String(s) + "'", sshArgv)
const { remoteMirrorOnlyDiff, SYNC_LIST_CAP } = fns

const PROFILE = { id: 'p1', host: 'h', user: 'u', port: 22 }
let cmds = []
const runnerOf = (stdout, ok = true) => async (p, cmd, stdinData, maxBytes, split, timeoutMs, role) => {
  cmds.push(typeof cmd === 'string' ? cmd : (cmd || []).join(' '))
  return { ok, stdout, error: ok ? '' : 'ssh failed', stderr: '' }
}

function tree(base, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(base, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content)
  }
}

console.log('A · 真实镜像目录 vs 远端 tar -tf 清单')
{
  const mirror = mkdtempSync(join(tmpdir(), 'rssh-diff-'))
  try {
    tree(mirror, {
      '.remote-ssh.json': '{"profileId":"p1"}',
      'README.md': '# 🌐 Remote Workspace / 远程工作区\n\n- Profile: p1\n',
      'src/app.ts': 'export const a = 1',
      'report.html': '<h1>done</h1>',
      'artifacts/check.json': '{}',
      'artifacts/summary.txt': 'ok'
    })
    cmds = []
    const r = await remoteMirrorOnlyDiff(runnerOf('README.md\nsrc/\nsrc/app.ts\n'), PROFILE, '/remote/proj', mirror, {})
    check(r.ok === true && r.mirrorPath === mirror, 'A1 只读对照成功，带 mirrorPath')
    check(r.onlyMirrorTotal === 3 && r.onlyMirror.join(',') === 'artifacts/check.json,artifacts/summary.txt,report.html',
      'A2 精确列出命令产物（镜像独有 3 条，排序且排除插件自有文件）')
    check(!r.onlyMirror.includes('.remote-ssh.json') && !r.onlyMirror.includes('README.md'), 'A3 插件自有占位文件不计入差异')
    check(!('remotePath' in r) && !('isAbort' in r), 'A4 只读结果不含推送字段（严格匹配 syncOutput schema）')
    check(cmds.length === 1 && /tar -cf - -C '\/remote\/proj'/.test(cmds[0]) && /\| tar -tf -/.test(cmds[0]) && !/tar xf/.test(cmds[0]), 'A5 只用一条只读 tar -cf|tar -tf 管道命令（不读目录为归档、无 tar xf 推送）')

    // 负向控制：把远端清单清空，全部普通文件应变成镜像独有；再让镜像文件都出现在远端，清单应归零
    const rEmpty = await remoteMirrorOnlyDiff(runnerOf(''), PROFILE, '/remote/proj', mirror, {})
    check(rEmpty.onlyMirrorTotal === 4, 'A6 变异负向控制：远端为空时 4 条普通文件全被列出（插件自有文件仍不计）')
    const rSynced = await remoteMirrorOnlyDiff(runnerOf('README.md\nsrc/\nsrc/app.ts\nreport.html\nartifacts/\nartifacts/check.json\nartifacts/summary.txt\n'), PROFILE, '/remote/proj', mirror, {})
    check(rSynced.ok === true && rSynced.onlyMirrorTotal === 0, 'A7 两端一致时 onlyMirrorTotal=0')
  } finally {
    rmSync(mirror, { recursive: true, force: true })
  }
}

console.log('B · paths / exclude / 截断 / 失败路径')
{
  const mirror = mkdtempSync(join(tmpdir(), 'rssh-diff-'))
  try {
    const many = {}
    for (let i = 0; i < SYNC_LIST_CAP + 5; i++) many['out/f' + i + '.txt'] = 'x'
    many['cache/tmp.bin'] = 'x'
    tree(mirror, many)
    cmds = []
    const r = await remoteMirrorOnlyDiff(runnerOf(''), PROFILE, '/remote/proj', mirror, {})
    check(r.ok === true && r.onlyMirrorTotal === SYNC_LIST_CAP + 6 && r.onlyMirror.length === SYNC_LIST_CAP,
      'B1 超过列表上限时只回传前 20 条 + 准确总数')
    check(r.truncated === true && /超过/.test(r.notice), 'B2 标 truncated 并给出提示')

    cmds = []
    const rScoped = await remoteMirrorOnlyDiff(runnerOf(''), PROFILE, '/remote/proj', mirror, { paths: ['out'], exclude: ['cache'] })
    check(rScoped.onlyMirrorTotal === SYNC_LIST_CAP + 5 && !rScoped.onlyMirror.some((x) => x.startsWith('cache/')),
      'B3 paths 收窄到 out/、exclude 过滤 cache/')
    check(cmds.length === 1 && /tar -cf - -C '\/remote\/proj'.*'out'/.test(cmds[0]) && /--exclude=/.test(cmds[0]),
      'B4 远端命令带 scope 与 shell 引用的 exclude')

    const rWild = await remoteMirrorOnlyDiff(runnerOf(''), PROFILE, '/remote/proj', mirror, { exclude: ['*.bin'] })
    check(!rWild.onlyMirror.some((x) => x.endsWith('.bin')) && rWild.onlyMirrorTotal === SYNC_LIST_CAP + 5,
      'B5 通配符 exclude 命中 cache/tmp.bin')

    const rFail = await remoteMirrorOnlyDiff(runnerOf('', false), PROFILE, '/remote/proj', mirror, {})
    check(rFail.ok === false && /远端目录清单读取失败/.test(rFail.error), 'B6 远端清单读取失败时明确报错')
  } finally {
    rmSync(mirror, { recursive: true, force: true })
  }
}

console.log('C · 工具注册与静态接线')
{
  const start = src.indexOf('name: "remote_ssh_diff"')
  check(start > 0, 'C1 注册了 remote_ssh_diff 工具')
  const tool = src.slice(start, src.indexOf('\n  register({', start))
  check(/runRemote\(subprocess/.test(tool), 'C2 走一次性 SSH，不占池化会话')
  check(/remoteMirrorOnlyDiff\(/.test(tool) && /stripAbort\(r\)/.test(tool), 'C3 调用只读对照并净化返回值')
  check(!/remoteSyncUp\(/.test(tool) && !/remoteSyncDown\(/.test(tool), 'C4 不触碰任何同步写路径')
  check(/additionalProperties: false/.test(tool) && /onlyMirror/.test(tool) && /onlyRemote/.test(tool) && /syncOptsFrom\(ws, args\)/.test(tool), 'C5 独立 diff schema（含 onlyMirror/onlyRemote，additionalProperties:false）与选项组装')
  check(/Read-only/.test(tool) && /不推送/.test(tool), 'C6 工具描述明确只读、不推送')
  check(/remote_ssh_diff/.test(grab(src, 'function remoteWorkspaceReadme')), 'C7 镜像目录说明文件列出新工具')
  check(/truncated: \{ type: "boolean" \}/.test(src.slice(src.indexOf('const syncOutput'), src.indexOf('const syncOutput') + 1500)),
    'C8 syncOutput 声明 truncated 字段')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
