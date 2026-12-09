/**
 * 已保存连接「原地修改」的回归测试（issue #43）。
 *
 * 现象：服务器端口每次开机都变，但设置面板里已保存的连接**改不了** —— 只能新建一条，
 * 而工作区、会话都挂在旧条目的 id 上，新建等于从头再来（镜像、会话、终端全丢）。
 * 根因：客户端只提供「新增」，没有任何编辑入口；宿主 `saveProfile` 虽然早就能按 id 更新，
 * 但改完身份（host/port/user/认证/私钥/跳板机）后**旧身份的池化会话与缓存没有作废**，
 * 而且镜像目录里的 `.remote-ssh.json`（内置终端 wrapper 的唯一连接来源）还是旧端口。
 *
 * 分七段：A 客户端入口；B 编辑态语义；C 宿主原地更新（id 不变 = 工作区/会话可继承）；
 * D identityChanged 只认连接身份字段（行为测试）；E dropProfileRuntime 真的关会话/清缓存/换代
 * （行为测试）；F 连带动作；G 负向控制与工作区继承。
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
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

/** 按花括号配对切出一段源码（含声明行行首）。 */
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

// ─────────────────────── A. 客户端：编辑入口 ───────────────────────
{
  console.log('A. 客户端：已保存的连接有「编辑」入口（而不是只能新增）')
  check(/onClick: function \(\) \{ edit\(p\); \}/.test(client), '每张连接卡片都有「编辑」按钮，闭包里带上该条目 p')
  const actions = client.slice(client.indexOf('h("div", { className: "rssh-actions" },'), client.indexOf('profiles.length === 0'))
  const iEdit = actions.indexOf('edit(p);')
  const iTest = actions.indexOf('test(p);')
  check(iEdit >= 0 && iTest > iEdit, '「编辑」排在「测试连接」之前（先改再测的常见顺序）')
  check(/disabled: busy/.test(actions), '按钮在请求进行中禁用（避免连点两次写成两条）')
}

// ─────────────────────── B. 客户端：编辑态语义 ───────────────────────
{
  console.log('B. 客户端：编辑态把 id 带进表单，取消/保存后回到新增态')
  const formLiteral = /\{ id: "", name: "", host: "", port: "22", user: "", authMethod: "key", keyPath: "", password: "", remoteRoot: "~", proxyJump: "" \}/g
  const nReset = (client.match(formLiteral) || []).length
  check(nReset >= 3, '「新增态」表单字面量在三处一致（初始 / 保存后 / 取消；实际 ' + nReset + '）')
  check(/id: p\.id,/.test(client), 'edit() 把 p.id 填进表单 —— 保存才会走「更新」而不是「新增」')
  check(/port: String\(p\.port \|\| 22\)/.test(client), '端口转成字符串回填（受控 input 的 value 类型一致）')
  check(/keyPath: p\.keyPath \|\| "",\n\s+password: "",/.test(client), '编辑时口令回填空串（不回显已存口令；宿主按「空=保留」处理）')
  check(/api\("saveProfile", Object\.assign\(\{\}, form, \{ port: parseInt\(form\.port, 10\) \|\| 22 \}\)\)/.test(client),
    '保存时整表单上传（含 id）—— 宿主靠 id 判断更新还是新增')
  check(/form\.id \? t\("settings\.saveEdit"\) : t\("common\.save"\)/.test(client), '按钮文案随编辑态切换（保存修改 / 保存）')
  check(/form\.id \? h\("button", \{ className: "rssh-btn", onClick: cancelEdit/.test(client), '编辑态才出现「取消编辑」，且只清表单不动已存条目')
  check(/form\.id \? t\("settings\.editTitle"\) : t\("settings\.add"\)/.test(client), '表单标题随之变「编辑连接」，不再一律显示「新增连接」')
  check(/id: "rssh-profile-form"/.test(client) && /h\(Modal, \{ open: true, onClose: closeForm, title: form\.id \? t\("settings\.editTitle"\)/.test(client),
    '点「编辑」在弹窗里打开表单（字段就在眼前，不用在长页面里找）')
  check(/function edit\(p\) \{[\s\S]*?setFormOpen\(true\);\s*\}/.test(client) && /function closeForm\(\) \{ if \(!busy\) cancelEdit\(\); \}/.test(client),
    'edit() 只填表单 + 打开弹窗；关掉弹窗（× / Esc）等同取消：清表单、不动已存条目')

  const keys = ['settings.edit', 'settings.saveEdit', 'settings.cancelEdit', 'settings.editTitle', 'settings.editingHint']
  for (const k of keys) {
    const n = (client.match(new RegExp('"' + k.replace(/\./g, '\\.') + '":', 'g')) || []).length
    check(n === 2, k + ' 在 zh/en 各定义一次（实际 ' + n + '）')
  }
}

// ─────────────────────── C. 宿主：原地更新 ───────────────────────
{
  console.log('C. 宿主：带 id 的保存是原地替换（id 不变 → 工作区与会话继续挂着）')
  check(/id: existing \? existing\.id : \(/.test(src), '带 id 命中已存条目时沿用原 id，只有新增才生成新 id')
  const branchStart = src.indexOf('      if (existing) {\n        const i = profiles.indexOf(existing);')
  const branchEnd = src.indexOf('      } else {', branchStart)
  check(branchStart > 0 && branchEnd > branchStart, '源码里能定位到「更新 / 新增」两支')
  const replaceBlock = src.slice(branchStart, branchEnd)
  check(/profiles\[i\] = record;/.test(replaceBlock), '原地替换那一行（不 append）')
  check(!/profiles\.push/.test(replaceBlock), '更新分支里没有 push（负向控制：否则会变成两条）')
  check(/profiles\.push\(record\);/.test(src.slice(branchEnd, src.indexOf('      await settingsFace.updateProfiles(profiles);'))),
    '新增分支才 push（对照：不是两支都走同一句）')
  check(/password: p\.authMethod === "password" \? \(p\.password \|\| \(existing && existing\.password\) \|\| ""\) : ""/.test(src),
    '口令留空 = 沿用已存值（改端口不必重输口令）')
  check(src.indexOf('await settingsFace.updateProfiles(profiles);') < src.indexOf('if (existing) {\n        const identityChanged'),
    '身份失效在写回设置之后（先落盘，再拆运行时；顺序反了会留下半截状态）')
  check(/return \{ ok: true, id: record\.id, profiles: publicProfiles\(profiles\) \};/.test(src), '返回 record.id，客户端据此拿到稳定身份')
  check(!/workspaces.*filter.*profileId === id/s.test(src.slice(src.indexOf('saveProfile: async'), src.indexOf('deleteProfile: async'))),
    '保存连接不会顺手删工作区条目（负向控制：那正是「会话丢失」的来源）')
}

// ─────────────────────── D. identityChanged 判定（行为测试）───────────────────────
{
  console.log('D. identityChanged 只认「连接身份」字段（行为测试，直接跑源码里的表达式）')
  const idStart = src.indexOf('const identityChanged =')
  const idEnd = src.indexOf('if (identityChanged) {', idStart)
  check(idStart > 0 && idEnd > idStart, '源码里能定位到身份比较表达式')
  const expr = src.slice(idStart, idEnd)
  const compute = new Function('existing', 'record', expr + '\nreturn identityChanged;')
  const base = { id: 'p1', name: 'n', host: 'h', port: 22, user: 'u', authMethod: 'key', keyPath: '/k', password: '', remoteRoot: '~', proxyJump: '' }
  const withChange = (patch) => compute(base, Object.assign({}, base, patch))

  check(compute(base, Object.assign({}, base)) === false, '什么都没改 → false')
  check(withChange({ port: 2222 }) === true, '改端口 → true（#43 的原始场景）')
  check(withChange({ host: 'h2' }) === true, '改主机 → true')
  check(withChange({ user: 'u2' }) === true, '换用户 → true')
  check(withChange({ keyPath: '/k2' }) === true, '换私钥 → true')
  check(withChange({ authMethod: 'password' }) === true, '换认证方式 → true')
  check(withChange({ proxyJump: 'bastion' }) === true, '加/改跳板机 → true（profileKey 不含它，不显式判就会被复用旧会话）')
  check(withChange({ password: 'pw2' }) === true, '改口令 → true（同一 host:port 上的旧连接必须重开）')
  check(withChange({ name: 'newname' }) === false, '只改名 → false（不该无谓踢掉会话）')
  check(withChange({ remoteRoot: '~/other' }) === false, 'remoteRoot 变了不算身份变（工作区各自带 remotePath）')
  check(compute(Object.assign({}, base, { port: '22' }), Object.assign({}, base, { port: 22 })) === false,
    '端口 "22" 与 22 视为同一值（手改配置/老版本存成字符串时不误判）')
  check(compute(Object.assign({}, base, { port: undefined }), Object.assign({}, base, { port: 22 })) === false,
    '缺省端口按 22 比（不因 undefined 与 22 不等而误踢会话）')
  check(!/remoteRoot|\.name/.test(expr), '负向控制：表达式里不出现 remoteRoot / name')
}

// ─────────────────────── E. dropProfileRuntime（行为测试）───────────────────────
{
  console.log('E. 旧身份运行时被真的拆掉：关会话 + 清六类缓存 + 换代')
  const makeSandbox = () => {
    const sessions = new Map()
    const readCache = new Map()
    const treeCache = new Map()
    const bytesCache = new Map()
    const gitStatusCache = new Map()
    const gitDiscoveryCache = new Map()
    const remoteHomeCache = new Map()
    const code = [
      grab('function profileKey(p)'),
      src.slice(src.indexOf('// ===== Windows 远程支持 ====='), src.indexOf('// ===== Windows 远程支持结束 =====')), // Windows 远程支持整块 helper（沙箱里没有 subprocess → isWinRemote 恒为 false，仍走 POSIX 分支）
      'const cacheEpochs = new Map();',
      grab('function cacheEpoch(pk)'),
      grab('function dropProfileRuntime(oldProfile)'),
      'return { profileKey, cacheEpoch, cacheEpochs, dropProfileRuntime, sessions, readCache, treeCache, bytesCache, gitStatusCache, gitDiscoveryCache, remoteHomeCache };'
    ].join('\n')
    const fn = new Function('sessions', 'readCache', 'treeCache', 'bytesCache', 'gitStatusCache', 'gitDiscoveryCache', 'remoteHomeCache', code)
    return fn(sessions, readCache, treeCache, bytesCache, gitStatusCache, gitDiscoveryCache, remoteHomeCache)
  }

  const sb = makeSandbox()
  const pA = { id: 'pA', host: 'h1', port: 22, user: 'u1', authMethod: 'key', keyPath: '/k1' }
  const pB = { id: 'pB', host: 'h2', port: 2200, user: 'u2', authMethod: 'key', keyPath: '/k2' }
  const kA = sb.profileKey(pA)
  const kB = sb.profileKey(pB)
  check(kA !== kB, '两个连接的 profileKey 不同（键里含 id/host/port/user/auth/keyPath）')
  check(sb.profileKey(Object.assign({}, pA, { port: 2222 })) !== kA, '改端口后 profileKey 变（新身份自然走新键）')

  const mk = () => ({ closed: false, close() { this.closed = true } })
  const sA1 = mk(); const sA2 = mk(); const sB1 = mk()
  sb.sessions.set(kA, sA1)
  sb.sessions.set(kA + '|git', sA2)
  sb.sessions.set(kB, sB1)
  for (const map of [sb.readCache, sb.treeCache, sb.bytesCache, sb.gitStatusCache, sb.gitDiscoveryCache, sb.remoteHomeCache]) {
    map.set(kA, { v: 1 })
    map.set(kA + '|/tmp/x', { v: 2 })
    map.set(kB, { v: 3 })
  }

  sb.dropProfileRuntime(pA)
  check(sb.sessions.size === 1 && sb.sessions.has(kB), '只留下别的连接的会话（自己的两条都删了）')
  check(sA1.closed && sA2.closed, '旧会话被 close()（不是只从表里删掉，否则连接会挂到空闲回收）')
  check(!sB1.closed, '别的连接的会话不受影响（负向控制）')
  const maps = ['readCache', 'treeCache', 'bytesCache', 'gitStatusCache', 'gitDiscoveryCache', 'remoteHomeCache']
  for (const name of maps) {
    const map = sb[name]
    check(!map.has(kA) && !map.has(kA + '|/tmp/x'), name + ' 里旧身份的条目（含带后缀的）全部删除')
    check(map.has(kB), name + ' 里别的连接的条目保留（负向控制）')
  }
  check(/^const gitDiscoveryCache = new Map\(\);$/m.test(src),
    'gitDiscoveryCache 在模块层（apply 外）：身份失效要能清它，放 apply 里会踩加载期 TDZ')
  check(sb.cacheEpochs.get(kA) === 2, '旧身份 epoch +1（兜底漏钩子的缓存命中）')
  check(sb.cacheEpoch(kB) === 1, '别的连接的 epoch 不动（负向控制）')

  // close() 抛异常也不能中断清理
  const sb2 = makeSandbox()
  sb2.sessions.set(sb2.profileKey(pA), { close() { throw new Error('boom') } })
  let threw = false
  try { sb2.dropProfileRuntime(pA) } catch (e) { threw = true }
  check(!threw, '某个会话 close() 抛错时不影响其余清理（否则保存连接会整个失败）')
  check(sb2.sessions.size === 0, '抛错的那条也已从表里移除')
}

// ─────────────────────── F. 连带动作 ───────────────────────
{
  console.log('F. 身份变更的连带动作：freshness 清空 + .remote-ssh.json 跟着改')
  check(/if \(identityChanged\) \{\n\s+dropProfileRuntime\(existing\);/.test(src), '身份变了才拆运行时（纯改名不拆）')
  const block = src.slice(src.indexOf('if (identityChanged) {'), src.indexOf('return { ok: true, id: record.id'))
  check(/freshnessForgetProfile\(wrapperDir, existing\.id\)/.test(block),
    '清掉该 profile 的「上次 push 的 size:mtime」记录（换机器后旧记录会把整棵树误标成已改动）')
  check(/await writeFile\(join\(w\.mirrorPath, "\.remote-ssh\.json"\), JSON\.stringify\(connInfo, null, 2\)/.test(block),
    '重写各镜像目录的 .remote-ssh.json —— 内置终端 wrapper 只读这一份，不跟着改就还是拨旧端口')
  check(/w\.profileId === record\.id && w\.mirrorPath/.test(block), '只改挂在这个连接下的工作区，且必须有镜像目录')
  check(/profileId: record\.id, host: record\.host, port: record\.port \|\| 22, user: record\.user/.test(block),
    '写的是新身份（record 而不是 existing）')
  check(/remotePath: w\.remotePath/.test(block), '远程路径沿用工作区原值（编辑端口不该改变工作区指向）')
  check(/catch \(e\) \{ failed\.push\(w\.id\); \}/.test(block), '每个工作区各自兜错（某个镜像目录被删了不该挡住其余工作区）')
  check(/if \(failed\.length\) \{\n\s+try \{ ctx\.logger\?\.warn/.test(block), '.remote-ssh.json 写失败只告警不阻塞保存（设置必须先落地）')
  check(/仍会拨旧地址/.test(block), '告警说清后果（用户能判断要不要重建工作区）')
}

// ─────────────────────── G. 工作区继承与负向控制 ───────────────────────
{
  console.log('G. 工作区继承：镜像目录与条目都按 profileId 认，不随 host/port 变')
  check(/const mirrorDir = \(existing && existing\.mirrorPath\) \? existing\.mirrorPath : join\(mirrorBaseDir\(\), wsId\);/.test(src),
    '同一工作区复用时沿用原镜像目录（里面有用户没推回去的本地改动）')
  check(/workspaces\.find\(\(w\) => w && w\.profileId === a\.profileId && String\(w\.remotePath\) === String\(a\.remotePath\)\)/.test(src),
    '工作区按「profileId + remotePath」去重 —— 改端口不会让同一个远端目录变成两个工作区')
  check(!/profileKey\(/.test(src.slice(src.indexOf('const mirrorDir ='), src.indexOf('const mirrorDir =') + 200)),
    '负向控制：镜像目录名不掺 profileKey（掺了改端口就会换目录，等于丢工作区）')
}

// ─────────────────────── H. 变异控制：断言真的有牙齿 ───────────────────────
{
  console.log('H. 把关键实现删掉后，对应断言必须失配（防止测试变成永远绿的摆设）')
  const dropCall = src.replace('          dropProfileRuntime(existing);\n', '')
  check(dropCall !== src, '变异点存在（源码里能删到那一行）')
  check(!/if \(identityChanged\) \{\n\s+dropProfileRuntime\(existing\);/.test(dropCall), '删掉 dropProfileRuntime → F 段失配')
  const noReplace = src.replace('profiles[i] = record;', '')
  check(!/profiles\[i\] = record;/.test(noReplace), '删掉原地替换 → C 段失配')
  const noJson = src.replace('              await writeFile(join(w.mirrorPath, ".remote-ssh.json"), JSON.stringify(connInfo, null, 2), "utf8");\n', '')
  check(noJson !== src, '变异点存在（能删到那句 writeFile）')
  check(!/await writeFile\(join\(w\.mirrorPath, "\.remote-ssh\.json"\), JSON\.stringify\(connInfo, null, 2\)/.test(
    noJson.slice(noJson.indexOf('if (identityChanged) {'), noJson.indexOf('return { ok: true, id: record.id'))),
    '不再写 .remote-ssh.json → F 段失配')
  const noEditBtn = client.replace('onClick: function () { edit(p); }, ', '')
  check(!/onClick: function \(\) \{ edit\(p\); \}/.test(noEditBtn), '删掉编辑按钮 → A 段失配')
  const noIdPass = client.replace('id: p.id,', '')
  check(!/id: p\.id,/.test(noIdPass), '编辑时不带 id → 保存就退化成新增（B 段失配）')
}

// ─────────────────────── I. 端到端：宿主写出的 JSON → wrapper 真的拨新端口 ───────────────────────
{
  console.log('I. 端到端：宿主写出的 connInfo 形状，wrapper 读得出新端口（真跑生成的 wrapper 脚本）')
  // connInfo 字面量直接从源码取：测试自己另抄一份字段名的话，宿主改了字段测试也不会红
  const cbStart = src.indexOf('const connInfo = {', src.indexOf('if (identityChanged) {'))
  if (cbStart < 0) throw new Error('saveProfile 里找不到 connInfo 构造')
  const braceAt = src.indexOf('{', cbStart)
  let depth = 0
  let j = braceAt
  for (; j < src.length; j++) {
    if (src[j] === '{') depth++
    else if (src[j] === '}') { depth--; if (depth === 0) break }
  }
  const literal = src.slice(braceAt, j + 1)
  const record = { id: 'p1', host: 'h2', port: 2222, user: 'u2', authMethod: 'key', keyPath: '/new/key', proxyJump: 'bastion', remoteRoot: '~' }
  const w = { id: 'w1', profileId: 'p1', mirrorPath: '/tmp/m', remotePath: '~/proj/DSH_Test' }
  const connInfo = new Function('record', 'w', 'return ' + literal)(record, w)
  check(connInfo.port === 2222 && connInfo.host === 'h2' && connInfo.user === 'u2', 'connInfo 写的是新身份（record 而不是 existing）')
  check(connInfo.profileId === 'p1' && connInfo.remotePath === '~/proj/DSH_Test', '工作区身份与远程路径保留（终端落点不变）')

  const marker = 'const wrapperJs = ['
  const ws = src.indexOf(marker)
  const we = src.indexOf('].join("\\n");', ws)
  check(ws > 0 && we > ws, '能取出插件生成的 wrapper 脚本文本')
  const scriptText = new Function('return ' + src.slice(ws + marker.length - 1, we + 1))().join('\n')

  const RUNNER = `
const Module = require('node:module');
const fs = require('node:fs');
const [target, cwdDir, capture] = process.argv.slice(2);
const orig = Module._load;
Module._load = function (request) {
  if (request === 'child_process' || request === 'node:child_process') {
    return { spawn(bin, args) { fs.appendFileSync(capture, JSON.stringify({ bin, args }) + '\\n'); return { on() {} } } };
  }
  return orig.apply(this, arguments);
};
process.chdir(cwdDir);
require(target);
`
  const dir = mkdtempSync(join(tmpdir(), 'rssh-edit-'))
  try {
    writeFileSync(join(dir, 'wrapper.js'), scriptText, 'utf8')
    writeFileSync(join(dir, 'runner.cjs'), RUNNER, 'utf8')
    writeFileSync(join(dir, '.remote-ssh.json'), JSON.stringify(connInfo, null, 2), 'utf8')
    const capture = join(dir, 'capture.jsonl')
    writeFileSync(capture, '')
    execFileSync(process.execPath, [join(dir, 'runner.cjs'), join(dir, 'wrapper.js'), dir, capture], { stdio: 'ignore', timeout: 30000 })
    const raw = readFileSync(capture, 'utf8').trim()
    check(raw.length > 0, 'wrapper 真的 spawn 了一个进程（不是回落到本地 shell）')
    const call = JSON.parse(raw.split('\n')[0])
    const argv = call.args.join(' ')
    check(argv.indexOf('-p 2222') >= 0, '用新端口 2222 拨号')
    check(!/-p 22(\s|$)/.test(argv), '负向控制：argv 里没有旧端口 22')
    check(argv.indexOf('u2@h2') >= 0, '用户与主机也是新的')
    check(call.args.indexOf('-i') >= 0 && argv.indexOf('/new/key') >= 0, '私钥路径跟着改')
    check(argv.indexOf('-J bastion') >= 0, '跳板机跟着改')
    check(/cd "[^"]*DSH_Test/.test(argv), '仍然 cd 到工作区的远程目录（改端口不改变终端落点）')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
