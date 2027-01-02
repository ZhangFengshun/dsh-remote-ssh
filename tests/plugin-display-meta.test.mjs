// 插件显示名测试（2.4.71）：DSH 插件管理页的标题/简介来自 package.json 的 `locale/<语言>.json`
// 的 `meta.title` / `meta.description`（dsh-app-boot package-meta.ts 的 readPluginMeta：经
// `<包名>/locale/en.json` 导出解析，再扫描同目录全部 *.json），缺省才回落到 npm 包名 / package.json
// description。此前没有 locale/，插件页显示的是完整包名 `@zhangfengshun/dsh-remote-ssh` 与一长串
// 英文描述；现在给本地化简称（中文「远程 SSH」、英文「Remote SSH」）与短简介。
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

let pass = 0
let fail = 0
const check = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) } }

console.log('A. locale 文件存在且符合 readPluginMeta 规则')
const LANGUAGE_ID = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u
const localeDir = join(root, 'locale')
check(existsSync(localeDir), 'A1 locale/ 目录存在')
const files = existsSync(localeDir) ? readdirSync(localeDir).filter((f) => f.endsWith('.json')) : []
check(files.includes('en.json'), 'A2 有 locale/en.json（readPluginMeta 必需的入口）')
check(files.includes('zh.json'), 'A3 有 locale/zh.json（中文界面）')
const dicts = {}
for (const f of files) {
  const lang = f.slice(0, -5)
  check(LANGUAGE_ID.test(lang), `A4 语言文件名合法：${f}`)
  const parsed = JSON.parse(readFileSync(join(localeDir, f), 'utf8'))
  const meta = parsed && parsed.meta
  check(meta && typeof meta.title === 'string' && meta.title.trim() !== '', `A5 ${f} meta.title 为非空字符串`)
  check(meta && typeof meta.description === 'string' && meta.description.trim() !== '', `A6 ${f} meta.description 为非空字符串`)
  dicts[lang] = meta
}
check(dicts.en && dicts.zh, 'A7 解析出 en / zh 两套字典')

console.log('B. 显示文本简洁')
check(dicts.zh.title === '远程 SSH', 'B1 中文标题 = 远程 SSH')
check(dicts.en.title === 'Remote SSH', 'B2 英文标题 = Remote SSH')
check(dicts.zh.title.length <= 12 && dicts.en.title.length <= 16, 'B3 标题足够短（不再是长包名）')
check(dicts.zh.title !== pkg.name && dicts.en.title !== pkg.name, 'B4 标题不等于 npm 包名')
check(/[\u4e00-\u9fff]/.test(dicts.zh.description), 'B5 中文简介是中文')
check(!/dsh-better-sidebar/.test(dicts.en.description + dicts.zh.description), 'B6 简介不再绑定 dsh-better-sidebar（内置页签已支持）')
check(dicts.en.description.length <= 180 && dicts.zh.description.length <= 70, 'B7 简介长度适中')
check(typeof pkg.description === 'string' && pkg.description.length <= 180, 'B8 package.json description 同步精简（无 locale 时的兜底）')

console.log('C. 导出与发布清单（Node 解析器要能取到 locale/*.json）')
check(pkg.exports && typeof pkg.exports === 'object', 'C1 package.json 有 exports')
check(pkg.exports['./locale/*.json'] === './locale/*.json', 'C2 exports 暴露 ./locale/*.json')
check(Array.isArray(pkg.files) && pkg.files.includes('locale'), 'C3 npm files 包含 locale（否则 tarball 里没有）')
{
  let resolved = ''
  try { resolved = import.meta.resolve('@zhangfengshun/dsh-remote-ssh/locale/en.json') } catch (e) { resolved = 'ERR ' + e.message }
  check(/\/locale\/en\.json$/.test(resolved.replace(/\\/g, '/')), 'C4 Node 自引用解析 @zhangfengshun/dsh-remote-ssh/locale/en.json 命中文件')
  let zhResolved = ''
  try { zhResolved = import.meta.resolve('@zhangfengshun/dsh-remote-ssh/locale/zh.json') } catch (e) { zhResolved = 'ERR ' + e.message }
  check(/\/locale\/zh\.json$/.test(zhResolved.replace(/\\/g, '/')), 'C5 Node 自引用解析 locale/zh.json')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
if (fail > 0) process.exit(1)
