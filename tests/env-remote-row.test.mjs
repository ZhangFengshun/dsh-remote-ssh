/**
 * 会话面板「环境」区的 `project` 行（DSH 0.3）回归测试。
 *
 * 现象：远程工作区会话里，「环境」显示的是**本地镜像目录**
 * （`<工作区 id> · C:\...\remote-workspaces\<id>`，菜单是「在文件夹显示 / 复制文件夹路径」），
 * 看不到 host 与远端路径 —— 内置的 `project` 行显示的就是会话工作目录，
 * 而远程工作区在本机只是一个镜像。
 *
 * 修法（两轮）：① 先**新增**一行（id `remote-ssh`）显示 `user@host` + 远端路径；
 * ② 用户反馈「还是显示本地路径」→ 改为**接管**内置 `project` 行（槽位目录：reusing a shipped id
 * replaces that cell）：远程会话以远端为主、本地镜像降为次要；**本地会话必须自己画工作目录**，
 * 否则那一行会凭空消失。
 *
 * 分四段：A 宿主端点行为（真跑源码里的函数体）；B 客户端接线与两种渲染；
 * C 双语键；D 变异控制。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(join(root, 'lib', 'index.js'), 'utf8')
const client = readFileSync(join(root, 'lib', 'client.js'), 'utf8')

let pass = 0
let fail = 0
const check = (cond, label) => {
  if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) }
}

function grab(text, marker) {
  const start = text.indexOf(marker)
  if (start < 0) throw new Error('源码里找不到: ' + marker)
  const declStart = text.lastIndexOf('\n', start)
  let i = text.indexOf('{', start)
  let depth = 0
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') { depth--; if (depth === 0) break }
  }
  return text.slice(declStart + 1, i + 1)
}

// ───────────────── A. 宿主端点（行为测试）─────────────────
{
  console.log('A. envForSession：会话 cwd → 远程连接与远端路径（非远程也要回 cwd）')
  const body = grab(src, 'envForSession: async (args) => {')

  const P = { id: 'p1', name: '超算', host: 'h1', port: 2222, user: 'u1', authMethod: 'key', keyPath: '/k' }
  const WS = { id: 'w1', profileId: 'p1', mirrorPath: 'C:/mirror/w1', remotePath: '~/proj', title: 'proj' }
  const make = (over) => {
    const o = over || {}
    return new Function(
      'sessionCwdFrom', 'remoteWorkspaceForPath', 'getProfile',
      'return ({ ' + body + ' }).envForSession;'
    )(
      o.sessionCwdFrom || (() => (o.cwd === undefined ? 'C:/mirror/w1' : o.cwd)),
      o.remoteWorkspaceForPath || (() => (o.hit === undefined ? { ws: WS, info: {}, root: WS.mirrorPath } : o.hit)),
      o.getProfile || (() => (o.profile === undefined ? P : o.profile))
    )
  }

  const r1 = await make()({})
  check(r1.ok === true && r1.remote === true, '远程工作区会话 → remote:true')
  check(r1.host === 'h1' && r1.user === 'u1' && r1.port === 2222, '带回 host / user / port')
  check(r1.remotePath === '~/proj', '带**远端**路径（不是本地镜像路径）')
  check(r1.mirrorPath === 'C:/mirror/w1' && r1.cwd === 'C:/mirror/w1', '同时带镜像路径与 cwd（客户端要画次要说明）')
  check(r1.profileName === '超算' && r1.profileId === 'p1', '带连接名与 id')

  const r2 = await make({ cwd: '' })({})
  check(r2.ok === true && r2.remote === false && r2.cwd === '', '会话没有 cwd → remote:false 且 cwd 为空串')

  const r3 = await make({ hit: null })({})
  check(r3.ok === true && r3.remote === false && r3.cwd === 'C:/mirror/w1',
    'cwd 不属于任何已注册远程工作区 → remote:false **但仍回 cwd**（本地行要画）')

  const r4 = await make({ profile: null })({})
  check(r4.ok === true && r4.remote === false && r4.cwd === 'C:/mirror/w1', '工作区指向的连接已删 → remote:false 且仍回 cwd')

  const r5 = await make({})({})
  check(!('password' in r5) && !('keyPath' in r5), '不外泄凭据（负向控制：无 password / keyPath）')

  const r6 = await make({ hit: { ws: Object.assign({}, WS, { remotePath: '' }), info: {}, root: WS.mirrorPath } })({})
  check(r6.remote === true && r6.remotePath === '', '远端路径为空时仍返回 remote:true（由客户端兜底显示）')
}

// ───────────────── B. 客户端接线与两种渲染 ─────────────────
{
  console.log('B. 客户端：接管内置 project 行，远程 / 本地两种渲染')
  check(/slots\.inject\("conversation\.session\.panel\.environment\.row"/.test(client), '注入 0.3 的 environment.row 槽位')
  check(/name: "conversation\.session\.panel\.environment\.row",\s*\n\s*id: "project",\s*\n\s*priority: -100,\s*\n\s*order: 0/.test(client),
    '用 **id=project + 更低 priority（-100）** 遮蔽内置行（0.3.0-rc.4 SlotCore：同 id 必须不同 priority 才能共存，越低越先渲染）')
  const envRowReg = /name: "conversation\.session\.panel\.environment\.row",[\s\S]*?id: "project",[\s\S]*?priority: (-?\d+)/.exec(client)
  check(!!envRowReg && Number(envRowReg[1]) < 0,
    '真实宿主复现的坑：内置 project 行 priority 默认 0，本插件必须用**负** priority（同 0 会抛 already has an entry with id "project" at priority 0）')
  const slotBlock = client.slice(client.indexOf('slots.inject("conversation.session.panel.environment.row"'), client.indexOf('slots.inject("conversation.session.panel.environment.row"') + 400)
  check(!/id: "remote-ssh"/.test(slotBlock), '该槽位不再用自建 id（否则会变成两行，本地路径仍在）')

  check(/function EnvRemoteRow\(props\)/.test(client), 'EnvRemoteRow 是函数组件')
  check(/api\("envForSession", \{ sessionId: sessionId \}\)/.test(client), '按 sessionId 取环境信息')
  check(/var envRowCache = \{\};/.test(client) && /envRowCache\[sessionId\] = v;/.test(client), '按 sessionId 缓存上次结果（切回会话不闪）')

  // 远程渲染
  check(/String\(info\.user \|\| ""\) \+ "@" \+ String\(info\.host \|\| ""\)/.test(client), '远程：主行显示 user@host')
  check(/t\("env\.remotePath"\) \+ " " \+ String\(info\.remotePath \|\| ""\)/.test(client), '远程：显示远端路径')
  check(/t\("env\.localMirror"\) \+ " " \+ String\(info\.mirrorPath\)/.test(client), '远程：本地镜像降为次要说明（仍可见但不作主行）')
  check(/copyBtn\(info\.remotePath, "remote"\)/.test(client), '远程：复制按钮复制的是**远端**路径')

  // 本地渲染（接管后必须自己画）
  check(/if \(!info\.cwd\) return null;/.test(client), '本地：只有 cwd 为空才不画（有 cwd 必须画，否则内置行凭空消失）')
  check(/className: "rssh-env-local"/.test(client) && /t\("env\.localDir"\)/.test(client), '本地：有自己的行与标签')
  check(/copyBtn\(info\.cwd, "local"\)/.test(client), '本地：复制按钮复制工作目录')
  check(!/if \(!info \|\| !info\.remote\) return null;/.test(client),
    '负向控制：不能再有「非远程就整行不画」的早退（那会让本地会话丢掉环境行）')

  check(/var alive = true;/.test(client) && /return function \(\) \{ alive = false; \};/.test(client), '异步结果回来前卸载则丢弃（避免 setState on unmounted）')
  check(/try \{\s*\n\s*if \(typeof slots\.inject === "function"\)/.test(client), '槽位注入整体兜错（老版本没有该槽位时不能拖垮 apply）')
  check(/ctx\.effect\(function \(\) \{\s*\n\s*return slots\.inject\("conversation\.session\.panel\.environment\.row"/.test(client), '注册放在 ctx.effect 里（卸载时自动撤销）')
}

// ───────────────── C. 双语键 ─────────────────
{
  console.log('C. 双语键齐备')
  for (const k of ['env.remotePath', 'env.localMirror', 'env.localDir', 'env.copy', 'env.copied']) {
    const n = (client.match(new RegExp('"' + k.replace(/\./g, '\\.') + '":', 'g')) || []).length
    check(n === 2, k + ' 在 zh/en 各定义一次（实际 ' + n + '）')
  }
}

// ───────────────── D. 变异控制 ─────────────────
{
  console.log('D. 变异控制：删掉关键实现，对应断言必须失配')
  const noEndpoint = src.replace('    envForSession: async (args) => {', '    envForSessionRemoved: async (args) => {')
  check(noEndpoint !== src, '变异点存在（端点名可改）')
  let threw = false
  try { grab(noEndpoint, 'envForSession: async (args) => {') } catch (e) { threw = true }
  check(threw, '删掉端点 → A 段失配')

  const backToOwnId = client.replace('                  id: "project",\n                  priority: -100,\n                  order: 0', '                  id: "remote-ssh",\n                  order: 10')
  check(backToOwnId !== client && !/id: "project",\s*\n\s*priority: -100,\s*\n\s*order: 0/.test(backToOwnId), '改回自建 id（不再接管）→ B 段失配')

  // 变异：删掉 priority（退回内置行同款默认 0）→ 真机上正是这个形态抛出 slot 冲突
  const dropPriority = client.replace('                  id: "project",\n                  priority: -100,\n                  order: 0', '                  id: "project",\n                  order: 0')
  check(dropPriority !== client, '变异点存在（priority 行可删）')
  const droppedPrio = /name: "conversation\.session\.panel\.environment\.row",[\s\S]*?id: "project",[\s\S]*?priority: (-?\d+)/.exec(dropPriority)
  check(!droppedPrio, '去掉 priority 后不再有负 priority 声明 → 负向断言失配（同 0 会被宿主 SlotCore 拒绝）')

  const dropLocal = client.replace('if (!info.cwd) return null;', 'return null;')
  check(dropLocal !== client && !/if \(!info\.cwd\) return null;/.test(dropLocal), '本地会话不再画行 → B 段失配')

  const noRemotePath = client.replace('t("env.remotePath") + " " + String(info.remotePath || "")', '""')
  check(noRemotePath !== client && !/t\("env\.remotePath"\)/.test(noRemotePath), '不再显示远端路径 → B 段失配')

  const oldEarlyReturn = client + '\n// if (!info || !info.remote) return null;'
  check(/if \(!info \|\| !info\.remote\) return null;/.test(oldEarlyReturn), '负向控制：断言能识别「非远程整行不画」这种回归写法')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
