/**
 * 自定义 DSH_HOME 后的镜像目录归属（issue #42）回归测试。
 *
 * 现象：DSH_HOME 指到 D 盘，DSH 本体数据都在 D 盘，只有本插件的远程工作区镜像还落在
 * `%USERPROFILE%\.dsh\remote-workspaces` —— 数据被劈成两个盘。
 * 根因：`mirrorBaseDir()` 写死 `join(homedir(), ".dsh", "remote-workspaces")`，不读 DSH_HOME，
 * 也不读宿主已经解析好的 `ctx.profileContext.home`。
 *
 * 本版解析顺序：profileContext.home（apply 注入）→ process.env.DSH_HOME → `~/.dsh`；
 * 并且 `isUnderMirrorBase()` 同时认「新根」和「历史根」，避免旧镜像目录被误判成本地路径。
 *
 * 分四段：A 解析顺序；B 旧根兼容；C 接线（镜像建在新根、旧 mirrorPath 不被改写）；D 变异控制。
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

function grab(marker) {
  const start = src.indexOf(marker)
  if (start < 0) throw new Error('源码里找不到: ' + marker)
  const declStart = src.lastIndexOf('\n', start)
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  return src.slice(declStart + 1, i + 1)
}

/** 用可控的 homedir/env/ctx 重建同一套解析函数（纯逻辑沙箱）。 */
function makeSandbox(opts) {
  const o = opts || {}
  const fakeHomedir = () => o.home || 'C:/Users/tester'
  const fakeJoin = (...parts) => parts.map((p) => String(p).replace(/\/+$/, '')).join('/').replace(/\/{2,}/g, '/')
  const env = Object.assign({}, o.env || {})
  const code = [
    'const process = { platform: ' + JSON.stringify(o.platform || 'win32') + ', env: ' + JSON.stringify(env) + ' };',
    grab('let dshHomeFromContext'),
    grab('function dshHomeDir'),
    grab('function mirrorBaseDir'),
    grab('function legacyMirrorBaseDirs'),
    grab('function isUnderMirrorBase'),
    'return { dshHomeDir, mirrorBaseDir, legacyMirrorBaseDirs, isUnderMirrorBase, setCtx: (v) => { dshHomeFromContext = v } };'
  ].join('\n')
  return new Function('homedir', 'join', code)(fakeHomedir, fakeJoin)
}

// ─────────────────────── A. 解析顺序 ───────────────────────
{
  console.log('A. DSH 数据根解析顺序（ctx → DSH_HOME → ~/.dsh）')
  const noCtx = makeSandbox({ env: { DSH_HOME: 'D:/dsh-data' } })
  check(noCtx.dshHomeDir() === 'D:/dsh-data', 'A1 无 ctx 时读 DSH_HOME')
  check(noCtx.mirrorBaseDir() === 'D:/dsh-data/remote-workspaces', 'A2 镜像根跟随 DSH_HOME（' + noCtx.mirrorBaseDir() + '）')

  const withCtx = makeSandbox({ env: { DSH_HOME: 'D:/dsh-data' } })
  withCtx.setCtx('E:/ctx-home')
  check(withCtx.dshHomeDir() === 'E:/ctx-home', 'A3 profileContext.home 优先于 DSH_HOME')
  check(withCtx.mirrorBaseDir() === 'E:/ctx-home/remote-workspaces', 'A4 镜像根跟随 ctx')

  const withEmptyCtx = makeSandbox({ env: { DSH_HOME: 'D:/dsh-data' } })
  withEmptyCtx.setCtx('   ')
  check(withEmptyCtx.dshHomeDir() === 'D:/dsh-data', 'A5 ctx 是空白字符串 → 回落到 DSH_HOME（不吞掉空白）')

  const noEnv = makeSandbox({ env: {} })
  check(noEnv.dshHomeDir() === 'C:/Users/tester/.dsh', 'A6 两者都没有 → ~/.dsh（老行为）')
  check(noEnv.mirrorBaseDir() === 'C:/Users/tester/.dsh/remote-workspaces', 'A7 老行为镜像根不变')

  const blankEnv = makeSandbox({ env: { DSH_HOME: '  ' } })
  check(blankEnv.dshHomeDir() === 'C:/Users/tester/.dsh', 'A8 DSH_HOME 是空白 → 视为未设置')
}

// ─────────────────────── B. 旧根兼容 ───────────────────────
{
  console.log('B. 历史镜像根仍算「镜像路径」')
  const sb = makeSandbox({ env: { DSH_HOME: 'D:/dsh-data' } })
  check(sb.isUnderMirrorBase('D:/dsh-data/remote-workspaces/w1/a.txt') === true, 'B1 新根下的文件 → 镜像路径')
  check(sb.isUnderMirrorBase('C:/Users/tester/.dsh/remote-workspaces/w0/a.txt') === true, 'B2 旧根下的文件 → 仍算镜像路径（issue #42 迁移期）')
  check(sb.isUnderMirrorBase('C:/Users/tester/.dsh/sessions/x.jsonl') === false, 'B3 非镜像目录 → 不算（不误伤 DSH 本体数据）')
  check(sb.isUnderMirrorBase('D:/dsh-data/remote-workspaces') === true, 'B4 根本身 → 算')
  check(sb.isUnderMirrorBase('D:/dsh-data/remote-workspaces-other/x') === false, 'B5 前缀相似但不同目录 → 不算（不做裸 startsWith）')

  const sameRoot = makeSandbox({ env: {} })
  check(JSON.stringify(sameRoot.legacyMirrorBaseDirs()) === '[]', 'B6 新根=旧根时不产生重复候选（' + JSON.stringify(sameRoot.legacyMirrorBaseDirs()) + '）')

  const posix = makeSandbox({ platform: 'linux', home: '/home/tester', env: { DSH_HOME: '/data/dsh' } })
  check(posix.mirrorBaseDir() === '/data/dsh/remote-workspaces', 'B7 POSIX 同样跟随 DSH_HOME')
  check(posix.isUnderMirrorBase('/home/tester/.dsh/remote-workspaces/w/a') === true, 'B8 POSIX 旧根也算镜像路径')
}

// ─────────────────────── C. 接线 ───────────────────────
{
  console.log('C. 接线（实现里的消费点）')
  check(/const mirrorDir = \(existing && existing\.mirrorPath\) \? existing\.mirrorPath : join\(mirrorBaseDir\(\), wsId\);/.test(src),
    'C1 新建工作区用 mirrorBaseDir()，已记录 mirrorPath 的工作区保持原路径（不搬旧数据）')
  check(/const wrapperDir = join\(dshHomeDir\(\), "remote-ssh"\);/.test(src), 'C2 终端 wrapper 目录也跟随 DSH 数据根')
  check(/dshHomeFromContext = ctx\.profileContext\.home\.trim\(\)/.test(src), 'C3 apply 从 profileContext.home 注入')
  check(src.indexOf('join(homedir(), ".dsh", "remote-workspaces")') < 0 || /legacyMirrorBaseDirs/.test(src),
    'C4 不存在写死的镜像根（或只作为历史候选）')
  const hardcoded = src.match(/join\(homedir\(\), "\.dsh", "remote-workspaces"\)/g) || []
  check(hardcoded.length === 1, 'C5 写死路径只保留 1 处（历史根候选），实际 ' + hardcoded.length + ' 处')
}

// ─────────────────────── D. 变异控制 ───────────────────────
{
  console.log('D. 变异控制')
  const broken = src.replace('  return join(dshHomeDir(), "remote-workspaces");', '  return join(homedir(), ".dsh", "remote-workspaces");')
  check(broken !== src, 'D1 变异：把镜像根改回写死 homedir')
  const brokenSb = (() => {
    const fakeHomedir = () => 'C:/Users/tester'
    const fakeJoin = (...p) => p.join('/')
    const code = [
      'const process = { platform: "win32", env: { DSH_HOME: "D:/dsh-data" } };',
      grab('let dshHomeFromContext'),
      grab('function dshHomeDir'),
      'function mirrorBaseDir() { return join(homedir(), ".dsh", "remote-workspaces"); }',
      'return { mirrorBaseDir };'
    ].join('\n')
    return new Function('homedir', 'join', code)(fakeHomedir, fakeJoin)
  })()
  check(brokenSb.mirrorBaseDir() === 'C:/Users/tester/.dsh/remote-workspaces', 'D2 变异版忽略 DSH_HOME（说明 A2 断言确实能抓到回归）')
}

console.log('')
console.log('  结果: ' + pass + ' 通过, ' + fail + ' 失败')
if (fail > 0) process.exitCode = 1