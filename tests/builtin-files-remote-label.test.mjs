// 内置「文件」页签（dsh-client-ui-sidebar-files）远端路径标签与观感优化测试（2.4.71）。
//
// 背景：不装 dsh-better-sidebar 时，DSH 0.4 内置文件页签头部 PathLabel 显示的是会话 cwd
// （本地镜像路径 ...\.dsh\remote-workspaces\<id>）。cwd 不能改，所以在渲染层把
// PathLabel（[data-path-label]）文本换成 "user@host:/远端/目录/" + "项目名"，打远程徽标、
// 给导航器/页面打 data-rssh-remote-files 供 CSS 使用，并自动展开远程工作区文件页的搜索框。
//
// 做法与 tree-root-label.test.mjs 一致：从 lib/client.js 提取**真实**函数文本，配极简 DOM 桩执行。
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const src = readFileSync(root + '/lib/client.js', 'utf8')

// ---- 1. 提取真实实现 ----
function grab(name) {
  const start = src.indexOf(name)
  if (start < 0) throw new Error(name + ' not found')
  const declStart = src.lastIndexOf('\n', start)
  let i = src.indexOf('{', start)
  let depth = 0
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  return src.slice(declStart + 1, i + 1)
}
const varLines = [
  /var remoteFilesMeta = \[\];[^\n]*/,
  /var REMOTE_LABEL_OBS = \{[^\n]*\};/,
  /var watchedRemoteLabels = \[\];[^\n]*/,
  /var watchedRemotePages = \[\];[^\n]*/,
  /var searchAuto = \{\};[^\n]*/,
].map((re) => { const m = src.match(re); if (!m) throw new Error('missing var: ' + re); return m[0] })
const fnNames = [
  'function normLocalPath',
  'function refreshRemoteFilesMeta',
  'function lookupRemoteFilesPath',
  'function remotePathParts',
  'function remoteLabelSpans',
  'function localPathOfLabel',
  'function watchRemoteLabel',
  'function observeRemoteLabel',
  'function fixRemotePathLabel',
  'function pageIsRemote',
  'function watchRemotePage',
  'function ensureRemoteSearchBar',
  'function applyRemoteFilesIn',
  'function recheckRemoteFiles',
]
const code = varLines.concat(fnNames.map(grab)).join('\n')

// ---- 2. 极简 DOM 桩（只实现被测代码用到的 API；选择器只支持 [attr] / [attr][attr]）----
function matchesSelector(el, sel) {
  const parts = sel.match(/\[[^\]]+\]/g) || []
  if (!parts.length || parts.join('') !== sel) return false
  for (const p of parts) {
    const name = p.slice(1, -1)
    if (el.getAttribute(name) === null) return false
  }
  return true
}
class El {
  constructor(tag, attrs) {
    this.tagName = String(tag).toUpperCase()
    this.nodeType = 1
    this.isConnected = true
    this.parentElement = null
    this.children = []
    this._attrs = {}
    this._text = ''
    this._listeners = {}
    this._clickCount = 0
    this._onClick = null
    if (attrs) for (const k in attrs) this._attrs[k] = String(attrs[k])
  }
  get childElementCount() { return this.children.length }
  get firstElementChild() { return this.children[0] || null }
  append(child) { child.parentElement = this; this.children.push(child); return child }
  get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text }
  set textContent(v) { this.children = []; this._text = String(v) }
  getAttribute(name) { return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null }
  setAttribute(name, value) { this._attrs[name] = String(value) }
  removeAttribute(name) { delete this._attrs[name] }
  matches(sel) { return matchesSelector(this, sel) }
  closest(sel) {
    let node = this
    while (node) { if (node.matches && node.matches(sel)) return node; node = node.parentElement }
    return null
  }
  querySelectorAll(sel) {
    const out = []
    const walk = (n) => { for (const c of n.children) { if (matchesSelector(c, sel)) out.push(c); walk(c) } }
    walk(this)
    return out
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null }
  addEventListener(type, fn, capture) { (this._listeners[type] || (this._listeners[type] = [])).push({ fn, capture: !!capture }) }
  click() {
    this._clickCount += 1
    const ls = this._listeners.click || []
    const ev = { target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} }
    for (const l of ls) if (l.capture) l.fn(ev)
    if (typeof this._onClick === 'function') this._onClick(ev, this)
    for (const l of ls) if (!l.capture) l.fn(ev)
  }
}

let pass = 0
let fail = 0
const check = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) } }

// ---- 3. 订阅：真实函数 + 注入 api / i18n / document ----
let apiResponses = {}
const api = async (method) => apiResponses[method] || { ok: false }
const dict = {
  zh: { 'files.remoteBadge': '远程', 'files.remotePathHint': '远程工作区路径（由 dsh-remote-ssh 显示）' },
  en: { 'files.remoteBadge': 'REMOTE', 'files.remotePathHint': 'Remote workspace path (shown by dsh-remote-ssh)' },
}
let lang = 'zh'
const i18n = { t: (k) => (dict[lang] && dict[lang][k]) || k }
const docBody = new El('body')
const documentStub = { body: docBody }
const env = new Function('api', 'i18n', 'document', 'MutationObserver', 'Date', code + '\nreturn { normLocalPath, refreshRemoteFilesMeta, lookupRemoteFilesPath, remotePathParts, fixRemotePathLabel, pageIsRemote, ensureRemoteSearchBar, applyRemoteFilesIn, recheckRemoteFiles, state: function () { return { meta: remoteFilesMeta, labels: watchedRemoteLabels, pages: watchedRemotePages, searchAuto: searchAuto } } };')(api, i18n, documentStub, undefined, Date)

const MIRROR = 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\wmydvef81c7ti'
const MIRROR2 = 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\wmsecond'
const REMOTE = '/data/home/zhang/RSI_RANS'
const WORKSPACES = { ok: true, workspaces: [
  { id: 'w1', profileId: 'p1', title: 'RSI', remotePath: REMOTE, mirrorPath: MIRROR },
  { id: 'w2', profileId: 'p2', title: 'Second', remotePath: '/srv/app/', mirrorPath: MIRROR2 },
  { id: 'w3', profileId: 'missing', title: 'NoProfile', remotePath: '/opt/np', mirrorPath: 'C:\\mirror\\np' },
] }
const PROFILES = { ok: true, profiles: [
  { id: 'p1', name: 'HPC', host: 'hpc.example.com', user: 'zhang' },
  { id: 'p2', name: 'Lab', host: 'lab.example.com', user: '' },
] }
apiResponses = { listWorkspaces: WORKSPACES, listProfiles: PROFILES }
const flush = () => new Promise((r) => setTimeout(r, 0))

/** PathLabel 结构：span[data-path-label][data-files-path][title] > span > [span.directory] + span.name
 *  真实 DOM 里 FilesBody 写的是 JSX 布尔属性 data-files-path（React 渲染成 "true"），路径只在 title 里。 */
function makePathLabel(path, dirText, nameText) {
  const label = new El('span', { 'data-path-label': 'true', 'data-files-path': 'true', title: path })
  const textSpan = label.append(new El('span'))
  let dirSpan = null
  if (dirText !== '') { dirSpan = textSpan.append(new El('span')); dirSpan.textContent = dirText }
  const nameSpan = textSpan.append(new El('span'))
  nameSpan.textContent = nameText
  return { label, textSpan, dirSpan, nameSpan }
}

/** 内置文件页：page > header(PathLabel + 搜索切换按钮) + navigator(aside[data-files-navigator]) */
function makeFilesPage(opts) {
  const page = new El('div', { 'data-files-page': 'true' })
  const header = page.append(new El('div'))
  const parts = opts.path.replace(/\\/g, '/').split('/')
  const name = parts.pop()
  const dir = parts.join('\\') + '\\'
  const pl = makePathLabel(opts.path, dir, name)
  header.append(pl.label)
  const toggle = header.append(new El('button', { 'data-files-search-toggle': 'true' }))
  const nav = page.append(new El('aside', { 'data-files-navigator': opts.pane || 'pane-1', 'data-files-root': opts.path }))
  if (opts.input) nav.append(new El('input', { 'data-files-search': 'true' }))
  docBody.append(page)
  return { page, header, pl, toggle, nav }
}

console.log('A. 元数据映射（listWorkspaces + listProfiles）')
await env.refreshRemoteFilesMeta()
await flush()
{
  const s = env.state()
  check(s.meta.length === 3, 'A1 构建 3 条镜像→远端映射')
  check(s.meta[0].key.length >= s.meta[1].key.length, 'A2 按 key 长度降序（最长前缀优先）')
  const m1 = s.meta.find((m) => m.remotePath === REMOTE)
  check(m1 && m1.hostLabel === 'zhang@hpc.example.com', 'A3 hostLabel = user@host')
  const m2 = s.meta.find((m) => m.remotePath === '/srv/app')
  check(m2 && m2.hostLabel === 'lab.example.com', 'A4 无 user 时 hostLabel = host；remotePath 去尾斜杠')
  const m3 = s.meta.find((m) => m.remotePath === '/opt/np')
  check(m3 && m3.hostLabel === '', 'A5 profile 缺失时 hostLabel 为空')
  const hitRoot = env.lookupRemoteFilesPath(MIRROR)
  check(hitRoot && hitRoot.suffix === '' && hitRoot.meta.remotePath === REMOTE, 'A6 镜像根精确命中')
  const hitChild = env.lookupRemoteFilesPath(MIRROR + '\\benchmarks\\sub\\A.txt')
  check(hitChild && hitChild.suffix === 'benchmarks/sub/A.txt', 'A7 子路径命中且 suffix 保留大小写')
  check(env.lookupRemoteFilesPath('c:\\users\\administrator\\.dsh\\remote-workspaces\\WMYDVEF81C7TI\\docs') !== null, 'A8 Windows 大小写不敏感')
  check(env.lookupRemoteFilesPath(MIRROR + '0\\x') === null, 'A9 前缀相同但不是子路径（w…ti0）不误命中')
  check(env.lookupRemoteFilesPath('D:\\local\\proj') === null, 'A10 本地路径不命中')
  check(env.normLocalPath('C:\\A\\B\\') === 'c:/a/b', 'A11 normLocalPath 归一化')
}

console.log('B. fixRemotePathLabel：根路径标签 → user@host:/远端/目录/ + 项目名')
const rootLabel = makePathLabel(MIRROR, 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\', 'wmydvef81c7ti')
{
  const ok = env.fixRemotePathLabel(rootLabel.label)
  check(ok === true, 'B1 命中远程映射返回 true')
  check(rootLabel.dirSpan.textContent === 'zhang@hpc.example.com:/data/home/zhang/', 'B2 目录段 = user@host:/远端目录/')
  check(rootLabel.nameSpan.textContent === 'RSI_RANS', 'B3 名称段 = 远端 basename')
  const title = rootLabel.label.getAttribute('title')
  check(title.indexOf('zhang@hpc.example.com:/data/home/zhang/RSI_RANS') === 0, 'B4 title = 完整远端路径')
  check(title.indexOf('远程工作区路径') >= 0, 'B5 title 附带本地化说明')
  check(rootLabel.label.getAttribute('data-rssh-remote-path') === '1', 'B6 打 data-rssh-remote-path 标记')
  check(rootLabel.label.getAttribute('data-rssh-remote-for') === MIRROR, 'B7 记下打补丁时的本地路径（用于 React 换路径后重存原文）')
  check(rootLabel.label.getAttribute('data-rssh-display') === title, 'B7b 记下展示用 title（区分 React 是否把 title 还原成新本地路径）')
  check(rootLabel.label.getAttribute('data-rssh-badge') === '远程', 'B8 远程徽标文案（zh）')
  check(rootLabel.label.getAttribute('data-rssh-orig-title') === MIRROR, 'B9 保存原始 title 以便映射失效时还原')
  check(rootLabel.label.getAttribute('data-rssh-orig-dir') === 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\', 'B10 保存原始目录段文本')
  check(rootLabel.label.getAttribute('data-rssh-orig-name') === 'wmydvef81c7ti', 'B11 保存原始名称段文本')
  // 幂等：再调一次不重写
  const dirBefore = rootLabel.dirSpan.textContent
  env.fixRemotePathLabel(rootLabel.label)
  check(rootLabel.dirSpan.textContent === dirBefore && rootLabel.nameSpan.textContent === 'RSI_RANS', 'B12 重复调用幂等')
}

console.log('C. 子路径 / 单 span / 无 hostLabel / 非远程')
{
  const child = makePathLabel(MIRROR + '/benchmarks/a.txt', 'x\\', 'a.txt')
  env.fixRemotePathLabel(child.label)
  check(child.dirSpan.textContent === 'zhang@hpc.example.com:/data/home/zhang/RSI_RANS/benchmarks/', 'C1 子孙文件：目录段带远端相对目录')
  check(child.nameSpan.textContent === 'a.txt', 'C2 子孙文件：名称段')
  check(child.label.getAttribute('title').indexOf('zhang@hpc.example.com:/data/home/zhang/RSI_RANS/benchmarks/a.txt') === 0, 'C3 子孙文件 title')

  const single = makePathLabel(MIRROR, '', 'wmydvef81c7ti')
  env.fixRemotePathLabel(single.label)
  check(single.dirSpan === null && single.nameSpan.textContent === 'zhang@hpc.example.com:/data/home/zhang/RSI_RANS', 'C4 单 span 时整段显示完整远端路径')

  const np = makePathLabel('C:\\mirror\\np', 'C:\\mirror\\', 'np')
  env.fixRemotePathLabel(np.label)
  check(np.dirSpan.textContent === '/opt/np'.replace(/\/$/, '').replace(/[^/]+$/, '') && np.nameSpan.textContent === 'np', 'C5 无 hostLabel：目录段为远端目录')
  check(np.label.getAttribute('title').indexOf('/opt/np') === 0 && np.label.getAttribute('title').indexOf('@') < 0, 'C6 无 hostLabel：title 无 @ 前缀')

  const local = makePathLabel('D:\\work\\local', 'D:\\work\\', 'local')
  check(env.fixRemotePathLabel(local.label) === false, 'C7 本地路径标签不触碰')
  check(local.dirSpan.textContent === 'D:\\work\\' && local.nameSpan.textContent === 'local', 'C8 本地标签文本原样')
  check(local.label.getAttribute('data-rssh-remote-path') === null, 'C9 本地标签无远程标记')
  const notLabel = new El('span', { 'data-files-path': MIRROR })
  check(env.fixRemotePathLabel(notLabel) === false, 'C10 非 PathLabel 元素直接忽略')
}

console.log('D0. 真实 DOM 细节：data-files-path 是布尔属性 "true"，路径只在 title 里')
{
  // 真实 DSH 文件页头部：data-files-path="true"、title=本地镜像路径
  const real = makePathLabel(MIRROR, 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\', 'wmydvef81c7ti')
  check(real.label.getAttribute('data-files-path') === 'true', 'D0a 构造与真实 DOM 一致（data-files-path="true"）')
  check(env.fixRemotePathLabel(real.label) === true, 'D0b 仍能按 title 识别本地镜像路径并打补丁')
  check(real.nameSpan.textContent === 'RSI_RANS', 'D0c 远端名称')
  // 仅文本被 React 还原（title 仍是我们写的展示串）→ 按 data-rssh-remote-for 认回原路径、重写文本，且不覆盖 orig-title
  real.dirSpan.textContent = 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\'
  real.nameSpan.textContent = 'wmydvef81c7ti'
  env.fixRemotePathLabel(real.label)
  check(real.nameSpan.textContent === 'RSI_RANS' && real.dirSpan.textContent === 'zhang@hpc.example.com:/data/home/zhang/', 'D0d 文本被还原后仍自愈')
  check(real.label.getAttribute('data-rssh-orig-title') === MIRROR, 'D0e orig-title 仍是本地路径')
  // 页面判定不依赖 data-files-path 的值
  const pg = new El('div', { 'data-files-page': 'true' })
  const hdr = pg.append(new El('div'))
  hdr.append(real.label)
  real.label.parentElement = hdr
  pg.append(new El('aside', { 'data-files-navigator': 'pane-d0', 'data-files-root': 'D:\\local' }))
  check(env.pageIsRemote(pg) === true, 'D0f 头部 PathLabel 在远程镜像内 → 页面判为远程（即便导航器 root 不是）')
  real.label.isConnected = false
}

console.log('D. React 还原自愈 / 切换路径 / 映射失效还原 / 语言切换')
{
  // React 重渲染把文本与 title 改回本地路径：再调 fix 应立刻恢复远端
  rootLabel.dirSpan.textContent = 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\'
  rootLabel.nameSpan.textContent = 'wmydvef81c7ti'
  rootLabel.label.setAttribute('title', MIRROR)
  env.fixRemotePathLabel(rootLabel.label)
  check(rootLabel.dirSpan.textContent === 'zhang@hpc.example.com:/data/home/zhang/' && rootLabel.nameSpan.textContent === 'RSI_RANS', 'D1 React 还原文本后自愈')
  check(rootLabel.label.getAttribute('title').indexOf('zhang@hpc') === 0, 'D2 React 还原 title 后自愈')

  // 切到另一个远程工作区：data-files-path 与文本都换成新的本地路径
  const el2 = makePathLabel(MIRROR2, 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\', 'wmsecond')
  env.fixRemotePathLabel(el2.label)
  check(el2.dirSpan.textContent === 'lab.example.com:/srv/' && el2.nameSpan.textContent === 'app', 'D3 第二工作区：lab.example.com:/srv/ + app')
  el2.label.setAttribute('data-files-path', MIRROR)
  el2.label.setAttribute('title', MIRROR)
  el2.dirSpan.textContent = 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\'
  el2.nameSpan.textContent = 'wmydvef81c7ti'
  env.fixRemotePathLabel(el2.label)
  check(el2.dirSpan.textContent === 'zhang@hpc.example.com:/data/home/zhang/' && el2.nameSpan.textContent === 'RSI_RANS', 'D4 同一标签换路径后重打补丁')
  check(el2.label.getAttribute('data-rssh-orig-name') === 'wmydvef81c7ti', 'D5 换路径后原文重存为新路径的本地文本')

  // 语言切换：徽标与提示跟随 i18n
  lang = 'en'
  env.fixRemotePathLabel(el2.label)
  check(el2.label.getAttribute('data-rssh-badge') === 'REMOTE', 'D6 切英文后徽标 = REMOTE')
  check(el2.label.getAttribute('title').indexOf('Remote workspace path') >= 0, 'D7 切英文后 title 说明跟随')
  lang = 'zh'
  env.fixRemotePathLabel(el2.label)
  check(el2.label.getAttribute('data-rssh-badge') === '远程', 'D8 切回中文徽标恢复')

  // 映射失效（工作区删除）：还原 local 文本与 title 并摘标（1s 复检也会遍历已观察标签）
  apiResponses = { listWorkspaces: { ok: true, workspaces: [] }, listProfiles: PROFILES }
  await env.refreshRemoteFilesMeta()
  await flush()
  env.recheckRemoteFiles()
  check(el2.label.getAttribute('data-rssh-remote-path') === null, 'D9 映射清空后摘掉远程标记')
  check(el2.dirSpan.textContent === 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\' && el2.nameSpan.textContent === 'wmydvef81c7ti', 'D10 映射清空后还原本地文本')
  check(el2.label.getAttribute('title') === MIRROR, 'D11 映射清空后还原 title')
  apiResponses = { listWorkspaces: WORKSPACES, listProfiles: PROFILES }
  await env.refreshRemoteFilesMeta()
  await flush()
  docBody.children.length = 0
}

console.log('E. applyRemoteFilesIn：远程页/导航器标记与搜索框自动展开')
{
  const ui = makeFilesPage({ path: MIRROR, pane: 'pane-r' })
  check(ui.pl.label.getAttribute('data-path-label') !== null, 'E0 页面已挂到 document.body')
  // 页面挂载时 MutationObserver 尚未触发时，refreshRemoteFilesMeta 已调用过 applyRemoteFilesIn(document.body)；
  // 但上面的 body 清空后重新挂载，手动跑一次模拟观察器回调
  env.applyRemoteFilesIn(ui.page)
  check(ui.page.getAttribute('data-rssh-remote-files') === '1', 'E1 远程文件页打 data-rssh-remote-files')
  check(ui.nav.getAttribute('data-rssh-remote-files') === '1', 'E2 远程导航器打 data-rssh-remote-files')
  check(ui.pl.nameSpan.textContent === 'RSI_RANS', 'E3 头部 PathLabel 被替换为远端名称')
  check(ui.toggle._clickCount === 1, 'E4 自动点击搜索切换按钮一次（展开搜索框）')
  const st = env.state().searchAuto['pane-r']
  check(st && st.state === 'opening', 'E5 状态记 opening')
  // 1200ms 内的复检不重复点击
  env.ensureRemoteSearchBar(ui.page)
  check(ui.toggle._clickCount === 1, 'E6 opening 窗口内不重复点击')
  // 搜索框出现 → 记 opened
  ui.nav.append(new El('input', { 'data-files-search': 'true' }))
  env.ensureRemoteSearchBar(ui.page)
  check(env.state().searchAuto['pane-r'].state === 'opened', 'E7 搜索框出现后记 opened')
  env.ensureRemoteSearchBar(ui.page)
  check(ui.toggle._clickCount === 1, 'E8 opened 后不再点击')
  // 用户亲手收起：点击切换按钮（此刻输入框还在）→ 记 closed；React 移除输入框后不再自动展开
  ui.toggle.click() // 无 _onClick，模拟 React 侧的「移除输入框」由测试手动做
  check(env.state().searchAuto['pane-r'].state === 'closed', 'E9 用户点击收起 → 记 closed')
  const input = ui.nav.querySelector('[data-files-search]')
  ui.nav.children.splice(ui.nav.children.indexOf(input), 1)
  env.ensureRemoteSearchBar(ui.page)
  check(ui.toggle._clickCount === 2, 'E10 closed 后不再自动点击（仅用户那一次）')
  check(env.state().searchAuto['pane-r'].state === 'closed', 'E11 状态保持 closed')
  ui.page.isConnected = false
  env.recheckRemoteFiles()
}

console.log('F. 本地工作区零影响 / 预览导航器 / 多面板独立')
{
  const localUi = makeFilesPage({ path: 'D:\\work\\local', pane: 'pane-l' })
  env.applyRemoteFilesIn(localUi.page)
  // 注意：makePathLabel 以 \ 切分目录，PathLabel 语义一致
  check(localUi.page.getAttribute('data-rssh-remote-files') === null, 'F1 本地工作区文件页无远程标记')
  check(localUi.nav.getAttribute('data-rssh-remote-files') === null, 'F2 本地导航器无远程标记')
  check(localUi.pl.nameSpan.textContent === 'local', 'F3 本地标签文本原样')
  check(localUi.toggle._clickCount === 0, 'F4 本地搜索框不被自动展开')
  localUi.page.isConnected = false

  // 预览旁的导航器（不在 data-files-page 内）：同样按 data-files-root 标远程
  const previewNav = docBody.append(new El('aside', { 'data-files-navigator': 'pane-p', 'data-files-root': MIRROR }))
  env.applyRemoteFilesIn(previewNav)
  check(previewNav.getAttribute('data-rssh-remote-files') === '1', 'F5 预览导航器远程打标')
  env.recheckRemoteFiles()
  check(previewNav.getAttribute('data-rssh-remote-files') === '1', 'F6 复检保持远程打标')
  apiResponses = { listWorkspaces: { ok: true, workspaces: [] }, listProfiles: PROFILES }
  await env.refreshRemoteFilesMeta()
  await flush()
  check(previewNav.getAttribute('data-rssh-remote-files') === null, 'F7 映射清空后预览导航器摘标')
  previewNav.isConnected = false
  apiResponses = { listWorkspaces: WORKSPACES, listProfiles: PROFILES }
  await env.refreshRemoteFilesMeta()
  await flush()

  // 两个远程面板各自独立
  const a = makeFilesPage({ path: MIRROR, pane: 'pane-a' })
  const b = makeFilesPage({ path: MIRROR2, pane: 'pane-b' })
  env.applyRemoteFilesIn(a.page)
  env.applyRemoteFilesIn(b.page)
  check(a.pl.nameSpan.textContent === 'RSI_RANS' && b.pl.nameSpan.textContent === 'app', 'F8 两个远程面板各自替换')
  check(a.toggle._clickCount === 1 && b.toggle._clickCount === 1, 'F9 两个面板各自自动展开一次')
  const inputA = a.nav.append(new El('input', { 'data-files-search': 'true' }))
  a.toggle.click()
  check(env.state().searchAuto['pane-a'].state === 'closed' && env.state().searchAuto['pane-b'].state === 'opening', 'F10 收起一个面板不影响另一个')
  check(inputA.parentElement === a.nav, 'F10b 输入框仍由页面管理')
  a.page.isConnected = false
  b.page.isConnected = false
  docBody.children.length = 0
}

console.log('G. recheckRemoteFiles 兜底与重试')
{
  const ui = makeFilesPage({ path: MIRROR, pane: 'pane-r2' })
  env.applyRemoteFilesIn(ui.page)
  // React 还原文本后，不调用 fix 直接走 1s 复检
  ui.pl.dirSpan.textContent = 'C:\\Users\\Administrator\\.dsh\\remote-workspaces\\'
  ui.pl.nameSpan.textContent = 'wmydvef81c7ti'
  env.recheckRemoteFiles()
  check(ui.pl.nameSpan.textContent === 'RSI_RANS' && ui.pl.dirSpan.textContent === 'zhang@hpc.example.com:/data/home/zhang/', 'G1 复检修复被 React 还原的标签')
  // 搜索框点击未生效（未出现 input）：把时间推进到窗口外 → 重试，最多 3 次
  const realNow = Date.now
  let fakeNow = realNow()
  Date.now = () => fakeNow
  let ui2 = null
  try {
    ui2 = makeFilesPage({ path: MIRROR, pane: 'pane-retry' })
    env.applyRemoteFilesIn(ui2.page)
    check(ui2.toggle._clickCount === 1, 'G2 首次点击')
    fakeNow += 1300
    env.ensureRemoteSearchBar(ui2.page)
    check(ui2.toggle._clickCount === 2, 'G3 1.2s 后重试第二次')
    fakeNow += 1300
    env.ensureRemoteSearchBar(ui2.page)
    check(ui2.toggle._clickCount === 3, 'G4 再重试第三次')
    fakeNow += 1300
    env.ensureRemoteSearchBar(ui2.page)
    check(ui2.toggle._clickCount === 3, 'G5 三次仍未展开则放弃，不打扰用户')
    ui2.page.isConnected = false
  } finally {
    Date.now = realNow
  }
  ui.page.isConnected = false
  docBody.children.length = 0
  const labelsBefore = env.state().labels.length
  ui.pl.label.isConnected = false
  ui2.pl.label.isConnected = false
  env.recheckRemoteFiles()
  check(env.state().pages.length === 0 && env.state().labels.length === labelsBefore - 2, 'G6 断开后的标签/页面被复检清理')
}

console.log('H. CSS 与词典与接线静态断言')
{
  const cssBlock = src.slice(src.indexOf('var CSS ='), src.indexOf('var NS = "dsh-remote-ssh"'))
  check(cssBlock.indexOf("[data-path-label][data-rssh-remote-path='1']::before") >= 0, 'H1 CSS：远程 PathLabel 前置徽标 ::before')
  check(cssBlock.indexOf('content:attr(data-rssh-badge)') >= 0, 'H2 CSS：徽标文案来自 data-rssh-badge（跟随语言）')
  check(cssBlock.indexOf('[data-files-navigator][data-rssh-remote-files=\'1\'] [data-files-body] li[data-files-entry=\'directory\'] > div > button > svg:first-child') >= 0, 'H3 CSS：远程文件树文件夹图标暖橙配色')
  check(/\[data-files-navigator\]\[data-rssh-remote-files='1'\][^{]*li\[data-files-entry\] > div > button\{padding:6px 10px;gap:7px\}/.test(cssBlock), 'H4 CSS：远程文件树行距放松')
  check(cssBlock.indexOf("data-rssh-remote-path='1'] > span > span:last-child{font-weight:600}") >= 0, 'H5 CSS：远端名称段加粗')
  check(cssBlock.indexOf('color:var(--dsw-alias-state-warn-label);background:var(--dsw-alias-state-warn-tertiary)') >= 0, 'H6 CSS：徽标配色走主题警告色 token（随明暗主题）')
  check(cssBlock.indexOf("svg:first-child{color:var(--dsw-alias-state-warn-primary)}") >= 0, 'H6b CSS：文件夹图标色走主题警告色 token（不写死颜色）')
  check(/"files\.remoteBadge": "远程"/.test(src) && /"files\.remoteBadge": "REMOTE"/.test(src), 'H7 zh/en 词典含 files.remoteBadge')
  check(/"files\.remotePathHint": "远程工作区路径/.test(src) && /"files\.remotePathHint": "Remote workspace path/.test(src), 'H8 zh/en 词典含 files.remotePathHint')
  check(/refreshRemoteFilesMeta\(\);\n\s*\/\/ 角标自检/.test(src) || /var titleTimer = setInterval\(function \(\) \{ refreshRemoteTitles\(\); refreshRemoteFilesMeta\(\); \}, 30000\);/.test(src), 'H9 30s 定时刷新同时刷新文件页元数据')
  check(/var recheckTimer = setInterval\(function \(\) \{ recheckWatched\(\); recheckRootLabels\(\); recheckRemoteFiles\(\); \}, 1000\);/.test(src), 'H10 1s 复检接入 recheckRemoteFiles')
  check(/applyRootLabelsIn\(node\);\n\s*\/\/ 内置文件页签的远端路径标签\/远程标记\/搜索框同样在绘制前处理\n\s*applyRemoteFilesIn\(node\);/.test(src), 'H11 MutationObserver 新增节点同步处理')
  check(/applyRootLabelsIn\(document\.body\);\n\s*applyRemoteFilesIn\(document\.body\);/.test(src), 'H12 全量扫描分支同样处理')
  check(/refreshRemoteFilesMeta\(\);\n\s*\/\/ 角标自检/.test(src), 'H13 启动时拉取远程文件页元数据')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
if (fail > 0) process.exit(1)
