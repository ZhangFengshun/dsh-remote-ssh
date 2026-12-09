// 设置页「远程连接」的界面改版：把形状钉住。
//
// 改版前的样子：每条连接一张灰卡，下面「编辑 / 测试连接 / 删除」三个一模一样的按钮（删除也不例外、也不问一声）；
// 添加 / 编辑表单一列到底、常驻在列表下方；工作区卡片套卡片；11–13px 的字；所有反馈挤在页面最下面一行。
// 改版后：照 DSH 设置页的行模式重画（见 lib/client.js 里的 CSS 注释），功能不变。
//
// 这个文件钉住六件事：
//   ① CSS 只引用主题 token，且拼出来的确实是一个字符串（行首 `+ ` 的拼接方式下，注释行后面多一个 `+`
//      就会变成对下一个字符串取正号 → NaN，真出过一次，靠「把 CSS 表达式求值一遍」兜住）；
//   ② 列表 / 弹窗 / 折叠区的结构（页面有 h2、连接行有状态点与标签、添加是虚线块、表单与删除确认都在弹窗里、
//      进阶设置默认收起、行头允许换行）；
//   ③ 删除必须先确认，确认文案写明会连带什么，确认弹窗里默认焦点在「取消」而不是「删除」；
//   ④ 反馈贴着出处（工作区的保存 / 同步结果在这张卡片上，进阶设置的保存在它自己的按钮旁）；
//      工作区标签说的是「已保存」的状态，草稿改了另加「未保存」；
//   ⑤ 带钩子的字段组件只能当组件渲染（h(Field, …)），不能直接调用 —— 直接调用会把 hook 记到父组件
//      头上，条件渲染时 hook 数量一变 React 就报错；
//   ⑥ 文案 zh / en 键集合一致。
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const client = readFileSync(root + '/lib/client.js', 'utf8')

let pass = 0
let fail = 0
const check = (cond, label) => {
  if (cond) { pass++; console.log('  ✓ ' + label) }
  else { fail++; console.log('  ✗ FAIL: ' + label) }
}
const count = (re) => (client.match(re) || []).length

/** 把 `var CSS = …;` 的表达式原样求值（就是浏览器里真正注进 <style> 的那段文字）。 */
function evalCss(text) {
  const m = /var CSS =\n([\s\S]*?);\n/.exec(text)
  if (!m) throw new Error('没找到 var CSS = …;')
  return new Function('return (' + m[1] + '\n);')()
}
const secStart = client.indexOf('function SettingsSection(props) {')
const sec = client.slice(secStart, client.indexOf('// =====', secStart))

console.log('A · CSS：求值结果与主题 token')
{
  const css = evalCss(client)
  check(typeof css === 'string' && css.length > 6000, 'CSS 表达式求值出一个足够长的字符串（实际 ' + (typeof css === 'string' ? css.length : typeof css) + '）')
  check(!/NaN/.test(css) && /^\.rssh-set\{display:flex/.test(css) && css.includes('.rssh-pick-empty{'), '没有 NaN 混进来；从 .rssh-set 开始，其余页签的规则也在（注释行后面没多出 `+`）')
  const literals = (css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) || []).filter((x) => x !== '%2381858C')
  check(literals.length === 0, '不写死颜色（唯一例外是下拉箭头 data-URI 里的描边色，data-URI 引用不了变量）：' + (literals.join(' ') || '无'))
  check(/--dsw-alias-settings-card-fill/.test(css) && /--dsw-alias-settings-card-stroke/.test(css) && /--dsw-radius-xl/.test(css), '卡片用宿主设置页的材质（settings-card 填充 / 描边 + xl 圆角）')
  check(/--dsw-alias-button-primary-fill/.test(css) && /--dsw-alias-label-primary-foreground/.test(css) && /--dsw-alias-state-error-primary/.test(css), '按钮有主按钮（品牌色填充）与危险按钮（错误色文字）两种，不再清一色')
  check(/\.rssh-btn\{[^}]*height:28px/.test(css) && /\.rssh-btn-md\{[^}]*height:36px/.test(css) && /\.rssh-dialogactions \.rssh-btn\{[^}]*height:36px/.test(css), '按钮规格与宿主 Button 一致（sm 28px / md 36px；弹窗底部一律 36px）')
  check(/\.rssh-input,\.rssh-select\{[^}]*height:32px/.test(css) && /\.rssh-input:focus,\.rssh-select:focus\{[^}]*--dsw-alias-state-business-primary/.test(css), '输入框 32px，聚焦用主色描边')
  check(/\.rssh-btn:focus-visible[^{]*\{[^}]*--dsw-focus-ring-color/.test(css) && /\.rssh-check:focus-visible/.test(css), '键盘焦点有焦点环（按钮 / 折叠标题 / 密码显隐 / 测试结果 / 勾选框）')
  check(/\.rssh-form\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css), '两列网格的列宽允许收缩（窄面板里不会溢出）')
  check(/\.rssh-rowhead\{[^}]*flex-wrap:wrap/.test(css) && /\.rssh-rowmain\{[^}]*min-width:200px/.test(css) && /\.rssh-rowname\{[^}]*text-overflow:ellipsis/.test(css), '行头允许换行、名称列最窄 200px、长名称省略号（设置面板的内容列只有约 560px）')
  check(/\.rssh-set-heading\{[^}]*font-size:16px;[^}]*font-weight:500/.test(css), '页面标题 16/24/500（与宿主「模型」设置页同款）')
  check(/\.rssh-editor \.rssh-select\{max-width:240px\}/.test(css), '进阶设置里的下拉不占满整行（只有两三个选项）')
  check(/@media \(hover: hover\)\{/.test(css) && !/\}\s*\n?\s*:hover/.test(css.replace(/@media \(hover: hover\)\{[\s\S]*$/, '')), '悬停效果都包在 (hover: hover) 里（触屏上点一下不会卡在悬停态）')
  check(/@media \(prefers-reduced-motion: reduce\)\{[^}]*\.rssh-dot-run\{animation:none\}/.test(css), '动画尊重 prefers-reduced-motion')
  check(/\.rssh-seg-btn\.active\{[^}]*--dsw-alias-label-primary-foreground/.test(css), '目录选择的分段按钮选中色也换成 token（原来是写死的 #fff）')
}

console.log('B · 结构：标题 / 列表 / 弹窗 / 折叠区')
{
  check(/h\("h2", \{ className: "rssh-set-heading" \}, t\("settings\.nav"\)\),\s*h\("p", \{ className: "rssh-set-intro" \}, t\("settings\.desc"\)\)/.test(sec), '页面有自己的 h2 标题 + 一句说明（settings.section 的标题要组件自己画）')
  check(!/远程文件」和「远程终端/.test(sec), '说明里不再提已经下线的页签（负向控制）')
  check(/function profileRow\(p\) \{[\s\S]*?className: dot[\s\S]*?"aria-label": dotText, role: "img"/.test(sec) && /rssh-dot-ok/.test(sec) && /rssh-dot-err/.test(sec) && /rssh-dot-run/.test(sec), '连接行有状态点（正常 / 失败 / 测试中 / 未测），带文字说明（不只靠颜色）')
  check(/className: "rssh-tag" \}, p\.authMethod === "password" \? t\("settings\.authPwdShort"\) : t\("settings\.authKeyShort"\)/.test(sec), '连接行有认证方式标签')
  check(/p\.proxyJump \? h\("span", \{ className: "rssh-tag"[^\n]*t\("settings\.viaJump"\)/.test(sec), '有跳板机时显示「经 …」')
  check(/\(\(p\.port && p\.port !== 22\) \? ":" \+ p\.port : ""\)/.test(sec), '地址里的端口只在不是 22 时显示')
  check(/className: "rssh-btn rssh-btn-danger", onClick: function \(\) \{ askDelete\(p\); \}/.test(sec), '「删除」是危险样式，点了先问一声（不是直接删）')
  check(/className: "rssh-add", onClick: addNew/.test(sec) && /"\+ " \+ t\("settings\.add"\)/.test(sec), '添加连接是列表末尾的虚线块（普通加号，不用全角 ＋）')
  check(/loadErr \? note\(loadErr, "err"\) : null/.test(sec) && /\(!loadErr && profiles\.length === 0\) \? h\("p", \{ className: "rssh-empty-set" \}, t\("settings\.empty"\)\)/.test(sec), '读不到连接列表时显示错误，不拿「还没有连接」冒充')
  check(/h\(React\.Fragment, \{ key: "ws" \}/.test(sec) && /t\("settings\.workspaces"\),\s*h\("span", \{ className: "rssh-set-count" \}/.test(sec), '工作区是独立小节（不再卡片套卡片），带数量')
  check(/: h\("p", \{ className: "rssh-empty-set" \}, t\("settings\.wsEmpty"\)\)/.test(sec), '一条工作区也没有时照样显示这一节，并告诉用户去哪儿建')
  const folds = sec.match(/h\("details", \{[^}]*\}/g) || []
  check(folds.length === 2 && folds.every((d) => d === 'h("details", { className: "rssh-fold" }'),
    '两处折叠：工作区的「写回与同步」+「高级设置」，都没有 open 属性 = 默认收起（实际 ' + folds.length + '）')
  check(/h\(Modal, \{ open: true, onClose: closeForm, title: form\.id \? t\("settings\.editTitle"\) : t\("settings\.add"\)/.test(sec), '添加 / 编辑在弹窗里')
  check(/h\("form", \{ className: "rssh-formwrap", id: "rssh-profile-form", onSubmit: function \(e\) \{ e\.preventDefault\(\); save\(false\); \} \}/.test(sec), '表单是真的 <form>（回车可提交）')
  check(/className: "rssh-form" \},\s*h\(Field, \{ wide: true, label: t\("settings\.name"\)/.test(sec) && /h\(Field, \{ label: t\("settings\.port"\)/.test(sec), '表单是两列网格：名称占满一行，端口 / 用户名并排')
  check(/autoFocus: true \}\),\s*h\(Field, \{ wide: true, label: t\("settings\.host"\) \+ " \*", required: true/.test(sec), '打开表单后焦点就在「名称」上；主机 / 用户名标了必填')
  check(/confirm \? h\(Modal, \{ open: true, onClose: function \(\) \{ if \(!deleting\) setConfirm\(null\); \}/.test(sec), '删除确认是弹窗（请求进行中不许关）')
  check(!/scrollIntoView/.test(client), '不再有「滚到页面下方的表单」那段代码（表单在弹窗里）')
  check(/role: kind === "err" \? "alert" : "status"/.test(sec), '反馈用 role=status，错误用 role=alert')
}

console.log('C · 删除确认的语义')
{
  check(/function askDelete\(p\) \{ setConfirm\(/.test(sec) && /function askDeleteWs\(ws\) \{ setConfirm\(/.test(sec), '行上的「删除」按钮只打开确认，不直接删')
  check(!/function del\(p\)/.test(sec) && (sec.match(/api\("deleteProfile"/g) || []).length === 1 && (sec.match(/api\("deleteWorkspace"/g) || []).length === 1, '删除请求只在一个地方发（doConfirm）')
  const dc = sec.slice(sec.indexOf('function doConfirm() {'), sec.indexOf('function openImport() {'))
  check(/if \(!c \|\| deleting\) return;\s*setDeleting\(true\);[\s\S]*?req\.then\(function \(r\) \{\s*setDeleting\(false\);\s*setConfirm\(null\);/.test(dc), 'doConfirm：确认之后才发请求，请求回来了才关弹窗')
  check(/else setResult\(\{ ok: false, msg: t\("settings\.errDelete"\)/.test(dc), '删除失败会报错，不静默')
  const dialog = sec.slice(sec.indexOf('// ---- 删除确认 ----'), sec.indexOf('// ---- 从 ~/.ssh/config 导入 ----'))
  check(/onClick: function \(\) \{ setConfirm\(null\); \}, autoFocus: true, disabled: deleting \}, t\("common\.cancel"\)\)/.test(dialog), '确认弹窗里默认焦点在「取消」')
  check(!/doConfirm, autoFocus/.test(dialog), '「删除」按钮不抢默认焦点（负向控制：回车不该直接删）')
  const cb = sec.slice(sec.indexOf('function confirmBody(c) {'), sec.indexOf('/** 确认之后才发请求'))
  check(/t\("settings\.confirmDeleteCascade"\)\.replace\("\{n\}", String\(kids\.length\)\)/.test(cb) && /\.replace\("\{names\}", kids\.map/.test(cb), '删连接时列出会被连带删掉的工作区（数量与名字）')
  check(/"settings\.confirmDeleteCascade": "它下面的 \{n\} 个远程工作区也会一并移除，本机的镜像目录会被删除：\{names\}。"/.test(client), '确认文案写明：连带工作区、本机镜像目录会被删')
  check(/"settings\.confirmDeleteWsBody": "「\{name\}」的本机记录会被移除，镜像目录一并删除/.test(client) && /还没推送到远端的改动会丢失，正在使用它的工作区会失效/.test(client), '删工作区的文案写明：镜像里没推送的改动会丢、正在用的会话会失效')
  check(/pSyncing = !!syncId && workspaces\.some\(function \(w\) \{ return w\.id === syncId && w\.profileId === p\.id; \}\)/.test(sec) && /disabled: busy \|\| running \|\| pSyncing/.test(sec), '这个连接下有工作区正在同步 / 推送时，「删除」先禁用')
}

console.log('D · 反馈贴着出处；标签说的是已保存的状态')
{
  check(/setSyncMsg\(\{ id: ws\.id, ok: null, msg: t\(down \? "sync\.syncing" : "sync\.pushing"\) \}\)/.test(sec) && /sm = \(syncMsg && syncMsg\.id === ws\.id\) \? syncMsg : null/.test(sec), '同步进度 / 结果记在这张工作区卡片上')
  check(/setGuardMsg\(\{ id: ws\.id, ok: true, msg: t\("settings\.saved"\) \}\)/.test(sec) && /gm = \(guardMsg && guardMsg\.id === ws\.id\) \? guardMsg : null/.test(sec) && /gm \? h\("span", \{ className: "rssh-inline-note/.test(sec), '护栏保存结果贴在这张卡片自己的按钮旁')
  check(/setAdvMsg\(\{ ok: true, msg: t\("settings\.saved"\) \}\)/.test(sec) && /advMsg \? h\("span", \{ className: "rssh-inline-note/.test(sec), '进阶设置的保存结果贴在它自己的按钮旁')
  check(!/prefsMsg/.test(sec), '不再有「所有反馈挤到页面最下面同一行」的 prefsMsg（负向控制）')
  const row = sec.slice(sec.indexOf('function wsRow(ws) {'), sec.indexOf('/** 进阶设置（默认收起）'))
  check(/ws\.writeBack !== false \? t\("settings\.wsWriteBackOn"\)/.test(row) && /splitList\(ws\.syncPaths\)/.test(row), '工作区标签取自已保存的记录（ws.*），不是草稿')
  check(/dirty \? h\("span", \{ className: "rssh-tag rssh-tag-dirty" \}, t\("settings\.unsaved"\)\) : null/.test(row), '草稿改了还没保存：另加一个「未保存」标签')
  check(/function mergeWorkspaces\(list, resetId\)/.test(sec) && /n\[w\.id\] = \(w\.id === resetId \|\| !g\[w\.id\]\) \? guardDraft\(w\) : g\[w\.id\]/.test(sec), '保存一张卡片只重置这一张的草稿，别处没保存的修改不会被冲掉')
  check(/forgetTest\(r\.id\)/.test(sec) && /if \(andTest && r\.id\) test\(\{ id: r\.id \}\)/.test(sec), '连接改过之后旧的测试结果作废；「保存并测试」保存后立刻测')
  check(/"settings\.saveAndTest": "保存并测试"/.test(client), '表单里有「保存并测试」（新增 → 测试不用两趟）')
  check(/if \(!String\(form\.host \|\| ""\)\.trim\(\) \|\| !String\(form\.user \|\| ""\)\.trim\(\)\) \{ setResult\(\{ ok: false, msg: t\("settings\.errRequired"\) \}\); return; \}/.test(sec), '主机 / 用户名为空：在弹窗里报错，不发请求')
  check(/portNum < 1 \|\| portNum > 65535/.test(sec), '端口先在界面这边校验范围（"abc" 不再被当成 22）')
  check(/hint: form\.id \? t\("settings\.pwKeepHint"\) : undefined/.test(sec), '编辑时密码框下面说明「留空 = 保留已保存的密码」')
}

console.log('E · 同步互斥锁放在模块级')
{
  check(/var syncLock = \{ id: "", act: "" \};/.test(client) && /function setSyncLock\(id, act\) \{/.test(client), '同步锁是模块级变量（设置页卸载再挂回来锁还在）')
  check(/api\(action, \{ id: ws\.id \}\)\.then\(function \(r\) \{\s*setSyncLock\("", ""\);/.test(sec), '正在跑的那次同步结束时一定会解锁（哪怕页面已经卸载过）')
  check(/return subscribeSync\(function \(\) \{ setSyncState\(\{ id: syncLock\.id, act: syncLock\.act \}\); \}\)/.test(sec), '组件订阅这把锁：重新挂上后能收到解锁')
  check(/setImportDlg\(function \(d\) \{\s*if \(!d \|\| !d\.loading\) return d;/.test(sec), '导入弹窗读主机列表期间被关掉后，不会再自己弹回来')
  check(/var dup = profiles\.some\(/.test(sec) && /sel\[hh\.name \+ "\|" \+ hh\.hostName\] = !dup;/.test(sec), '导入时已经添加过的主机默认不勾（没有 id 的保存 = 新增）')
  check(/picked\.length === 0\) \{ setImportDlg\(Object\.assign\(\{\}, importDlg, \{ error: t\("settings\.importNone"\) \}\)\); return; \}/.test(sec), '一个主机都没勾：在弹窗里提示，不报「已导入 0 个」')
  check(/t\("settings\.importPartial"\)\.replace\("\{ok\}", String\(picked\.length - failed\.length\)\)/.test(sec), '导入逐条统计成败，有失败就照实报')
  check(/runSync\(ws, "syncDown"\); \}, disabled: !!syncId \}, \(syncing && syncAct === "down"\) \? t\("sync\.syncing"\) : t\("sync\.down"\)\)/.test(sec), '同步进行中禁用，被同步的那一张按钮写「同步中…」')
}

console.log('F · 带钩子的字段只能当组件渲染')
{
  const field = client.slice(client.indexOf('function Field(props) {'), client.indexOf('/** 字段：标签 + 下拉框'))
  check(/React\.useId/.test(field), 'Field 用 useId 生成 id（标签与控件关联）')
  check(/htmlFor: id/.test(field) && /id: id, className: "rssh-input"/.test(field) && /"aria-describedby": hintId \|\| undefined/.test(field), 'label[for] 指向自己的 input，说明文字用 aria-describedby 挂上')
  const secret = client.slice(client.indexOf('function SecretField(props) {'), client.indexOf('// ======================================================================\n    // 远程操作弹窗'))
  check(/React\.useState\(false\)/.test(secret) && /type: show \? "text" : "password"/.test(secret), 'SecretField 自己记「显示 / 隐藏」')
  const plain = [/\bField\(\{/g, /\bSelectField\(\{/g, /\bSecretField\(\{/g].reduce((n, re) => n + count(re), 0)
  check(plain === 0, '没有任何地方直接调用 Field / SelectField / SecretField（实际 ' + plain + '）')
  check(count(/h\(Field, \{/g) >= 15 && count(/h\(SelectField, \{/g) === 2 && count(/h\(SecretField, \{/g) === 1, '调用点都是元素形式（Field ' + count(/h\(Field, \{/g) + ' / SelectField ' + count(/h\(SelectField, \{/g) + ' / SecretField ' + count(/h\(SecretField, \{/g) + '）')
  // 条件渲染确实存在（所以上面那条不是杞人忧天）
  check(/form\.authMethod === "key" \? h\(Field,/.test(client) && /form\.authMethod === "password" \? h\(SecretField,/.test(client), '表单里按认证方式条件渲染字段（直接调用就会在这里炸）')
}

console.log('G · 文案：新键在 zh / en 各定义一次，键集合一致')
{
  const keys = [
    'settings.connections', 'settings.testing', 'settings.notTested', 'settings.lastTestOk', 'settings.lastTestFail',
    'settings.authKeyShort', 'settings.authPwdShort', 'settings.viaJump', 'settings.show', 'settings.hide',
    'settings.advanced', 'settings.writeBackSync', 'settings.wsWriteBackHint', 'settings.wsWriteBackOn', 'settings.wsWriteBackOff',
    'settings.wsScopeAll', 'settings.wsScopeN', 'settings.unsaved', 'settings.wsEmpty', 'settings.listHint', 'settings.listSep',
    'settings.nodePathHint', 'settings.writeBackFreshnessHint', 'settings.saveAndTest', 'settings.pwKeepHint',
    'settings.errRequired', 'settings.errPort', 'settings.errLoad', 'settings.errDelete', 'settings.deleteBlockedSync',
    'settings.confirmDeleteTitle', 'settings.confirmDeleteBody', 'settings.confirmDeleteCascade', 'settings.confirmDeleteWsTitle',
    'settings.confirmDeleteWsBody', 'settings.doImport', 'settings.importNone', 'settings.importPartial', 'common.cancel',
  ]
  for (const k of keys) {
    const n = count(new RegExp('"' + k.replace(/\./g, '\\.') + '":', 'g'))
    check(n === 2, k + ' 在 zh/en 各定义一次（实际 ' + n + '）')
  }
  check(/"settings\.wsScopeN": "同步 \{n\} 项"/.test(client) && /\.replace\("\{n\}", String\(scope\.length\)\)/.test(client), '「同步 {n} 项」的占位符在代码里真的被替换')
  const zh = client.slice(client.indexOf('var zh = {'), client.indexOf('var en = {'))
  const en = client.slice(client.indexOf('var en = {'), client.indexOf('var i18n = {'))
  const zhKeys = new Set([...zh.matchAll(/"([a-z]+\.[A-Za-z]+)":/g)].map((m) => m[1]))
  const enKeys = new Set([...en.matchAll(/"([a-z]+\.[A-Za-z]+)":/g)].map((m) => m[1]))
  const onlyZh = [...zhKeys].filter((k) => !enKeys.has(k))
  const onlyEn = [...enKeys].filter((k) => !zhKeys.has(k))
  check(onlyZh.length === 0 && onlyEn.length === 0, 'zh / en 的键集合一致（只在 zh：' + (onlyZh.join(',') || '无') + '；只在 en：' + (onlyEn.join(',') || '无') + '）')
  check(/"settings\.add": "Add Connection"/.test(client) && /"sync\.fail": "Sync failed: "/.test(client), '英文文案对得上：Add Connection；Sync failed 后面带冒号（要接报错原文）')
  check(/"sync\.down": "↓ 同步到本地",/.test(client) && /"sync\.up": "↑ 推送到远端",/.test(client), '同步 / 推送按钮写明方向，用普通箭头（不是会变成彩色表情的 ⬇）')
}

console.log('H · 变异控制：把改版拆掉，上面的断言必须失配')
{
  // ① 注释行后面多一个 `+`（真出过的 NaN）
  const badCss = client.replace('      /* ---- 其余页签（远程文件 / 终端 / 目录选择）共用的控件：换成同一套按钮、输入框 ---- */\n', '      /* x */ +\n')
  let nan = false
  try { nan = /NaN/.test(evalCss(badCss)) } catch (e) { nan = true }
  check(badCss !== client && nan, '注释行后面多一个 `+` → A 段的「没有 NaN」失配')
  // ② 把一处元素形式改回直接调用
  const badCall = client.replace('form.authMethod === "password" ? h(SecretField, {', 'form.authMethod === "password" ? SecretField({')
  check(badCall !== client && (badCall.match(/\bSecretField\(\{/g) || []).length === 1, '直接调用 SecretField → F 段失配')
  // ③ 行上的「删除」直接删
  const noConfirm = client.replace('onClick: function () { askDelete(p); }', 'onClick: function () { api("deleteProfile", { id: p.id }); }')
  const rowSlice = (t) => t.slice(t.indexOf('function profileRow(p) {'), t.indexOf('function testNote('))
  check(noConfirm !== client && !/askDelete\(p\)/.test(rowSlice(noConfirm)) && (noConfirm.match(/api\("deleteProfile"/g) || []).length === 2, '行上的「删除」直接删 → B / C 段失配')
  // ④ 标签改回取草稿（未保存的修改会被显示成已生效）
  const fromDraft = client.replace('var scope = splitList(ws.syncPaths);', 'var scope = splitList(g.syncPaths);')
  check(fromDraft !== client && !/splitList\(ws\.syncPaths\)/.test(fromDraft.slice(fromDraft.indexOf('function wsRow(ws) {'), fromDraft.indexOf('/** 进阶设置（默认收起）'))), '工作区标签改回取草稿 → D 段失配')
  // ⑤ 焦点挪到「删除」上
  const badFocus = client.replace('onClick: function () { setConfirm(null); }, autoFocus: true, disabled: deleting }', 'onClick: function () { setConfirm(null); }, disabled: deleting }')
  check(badFocus !== client && !/autoFocus: true, disabled: deleting \}, t\("common\.cancel"\)\)/.test(badFocus), '确认弹窗的默认焦点不在「取消」上 → C 段失配')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
