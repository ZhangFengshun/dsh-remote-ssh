#!/usr/bin/env node
/**
 * 真机验证：镜像根跟随 DSH_HOME / profileContext.home（issue #42）。
 *
 * 做法：把插件里真实的 `dshHomeDir / mirrorBaseDir / legacyMirrorBaseDirs / isUnderMirrorBase`
 * 切片出来，在**真实文件系统**上建两套根（模拟 D 盘 DSH_HOME 与 C 盘旧目录），逐项断言：
 *   · 新根 = `<DSH_HOME>/remote-workspaces`；
 *   · 旧根不被误判成普通本地目录（迁移期仍算镜像路径）；
 *   · 兄弟目录不会被裸 startsWith 误伤。
 *
 * 用法：
 *   node scripts/verify-dsh-home-mirror.mjs
 * 不接触用户真实的 DSH_HOME（全部在临时目录里模拟）。
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(join(root, 'lib', 'index.js'), 'utf8')

let pass = 0, fail = 0
const check = (c, l) => { if (c) { pass++; console.log('  ✓ ' + l) } else { fail++; console.log('  ✗ FAIL: ' + l) } }

function grab(marker) {
  const start = src.indexOf(marker)
  if (start < 0) throw new Error('源码里找不到: ' + marker)
  const declStart = src.lastIndexOf('\n', start)
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}') { depth--; if (depth === 0) break } }
  return src.slice(declStart + 1, i + 1)
}

function build(homeDir, envHome) {
  const moduleCode = [
    'const process = { platform: ' + JSON.stringify(process.platform) + ', env: ' + JSON.stringify(envHome ? { DSH_HOME: envHome } : {}) + ' };',
    grab('let dshHomeFromContext'),
    grab('function dshHomeDir'),
    grab('function mirrorBaseDir'),
    grab('function legacyMirrorBaseDirs'),
    grab('function isUnderMirrorBase'),
    'return { dshHomeDir, mirrorBaseDir, legacyMirrorBaseDirs, isUnderMirrorBase, setCtx: (v) => { dshHomeFromContext = v } };'
  ].join('\n')
  return new Function('homedir', 'join', moduleCode)(() => homeDir, join)
}

const tmp = mkdtempSync(join(tmpdir(), 'dsh-issue42-'))
try {
  const fakeUserHome = join(tmp, 'users', 'tester')           // 模拟 %USERPROFILE%
  const customHome = join(tmp, 'D-drive', 'dsh-data')         // 模拟自定义 DSH_HOME
  const legacyBase = join(fakeUserHome, '.dsh', 'remote-workspaces')
  const newBase = join(customHome, 'remote-workspaces')

  mkdirSync(legacyBase, { recursive: true })
  mkdirSync(join(legacyBase, 'w-old'), { recursive: true })
  writeFileSync(join(legacyBase, 'w-old', 'a.txt'), 'old')
  mkdirSync(join(customHome), { recursive: true })

  console.log('1. 自定义 DSH_HOME（环境变量）')
  const envSb = build(fakeUserHome, customHome)
  check(envSb.mirrorBaseDir() === newBase, '1a 镜像根 = <DSH_HOME>/remote-workspaces（' + envSb.mirrorBaseDir() + '）')
  check(envSb.isUnderMirrorBase(join(newBase, 'w1', 'f')) === true, '1b 新根下的路径 → 镜像路径')
  check(envSb.isUnderMirrorBase(join(legacyBase, 'w-old', 'a.txt')) === true, '1c 旧根下的文件仍算镜像路径（迁移期不误判）')

  console.log('2. profileContext.home 优先于环境变量')
  const ctxSb = build(fakeUserHome, customHome)
  ctxSb.setCtx(customHome)
  check(ctxSb.mirrorBaseDir() === newBase, '2a ctx 生效')
  const otherCtx = build(fakeUserHome, customHome)
  otherCtx.setCtx(join(tmp, 'E-drive', 'ctx'))
  check(otherCtx.mirrorBaseDir() === join(tmp, 'E-drive', 'ctx', 'remote-workspaces'), '2b ctx 覆盖 env（' + otherCtx.mirrorBaseDir() + '）')

  console.log('3. 没有 DSH_HOME 时保持老行为')
  const legacySb = build(fakeUserHome, '')
  check(legacySb.mirrorBaseDir() === legacyBase, '3a 回落到 ~/.dsh/remote-workspaces')
  check(JSON.stringify(legacySb.legacyMirrorBaseDirs()) === '[]', '3b 新根=旧根时没有重复候选')

  console.log('4. 边界：兄弟目录 / 空值 / 大小写')
  check(envSb.isUnderMirrorBase(newBase + '-sibling/x') === false, '4a 前缀相似的兄弟目录 → false')
  check(envSb.isUnderMirrorBase('') === false, '4b 空串 → false')
  if (process.platform === 'win32') check(envSb.isUnderMirrorBase(newBase.toUpperCase()) === true, '4c Windows 大小写无关')
  else check(envSb.isUnderMirrorBase(newBase.toUpperCase()) === false, '4c POSIX 大小写有关')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log('')
console.log(fail ? '  结果: ' + fail + ' 项失败（' + pass + ' 项通过）' : '  结果: 全部通过（' + pass + ' 项）')
process.exit(fail ? 1 : 0)