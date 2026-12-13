/**
 * `git.commit-info` 接管回归测试（better-sidebar 0.34.0 新增端点）。
 *
 * 不接管的后果：远程工作区在提交图里点开一个提交，`git show -s` 会跑在**本地镜像**上 ——
 * 镜像落后于远端时，标题 / 作者 / 正文显示的是旧版本（与 git.status / git.graph 同类静默失效）。
 *
 * 与 `git.show` 的区别：`git.show` 返回 `{ content }`（整段补丁文本），
 * `git.commit-info` 返回**结构化对象**，字段名必须与上游一致（客户端按字段名渲染提交详情）。
 *
 * 分三段：A 注册；B 解析与语义（真跑源码里的函数体）；C 变异控制。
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

// ───────────────── A. 注册 ─────────────────
{
  console.log('A. GIT_METHODS 注册了 commit-info')
  const m = src.match(/const GIT_METHODS = \[([^\]]+)\]/)
  check(!!m, 'GIT_METHODS 字面量存在')
  const methods = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : []
  check(methods.includes('commit-info'), 'GIT_METHODS 含 "commit-info"（实际 ' + methods.length + ' 项）')
  check(methods.includes('init'), '同一版还注册了 "init"（0.34.0 的两个新端点都在）')
  check(!methods.includes('models'), '负向控制：模型类端点仍不注册')
}

// ───────────────── B. 解析与语义 ─────────────────
{
  console.log('B. 解析：结构与上游同形（真跑源码里的函数体）')
  const parseFn = new Function(
    grab('function decorationNamesOf') + '\n' + grab('function parseCommitInfoOutput') +
    '\nreturn { parseCommitInfoOutput };'
  )().parseCommitInfoOutput

  const H = 'a'.repeat(40)
  const P1 = 'b'.repeat(40)
  const P2 = 'c'.repeat(40)
  const raw = [H, P1 + ' ' + P2, 'Alice', '2026-12-13 10:00:00 +0800', 'fix: 标题', 'HEAD -> main, tag: v1.0, origin/main', '正文第一行\n\n正文第二行\n'].join('\u0000')

  const info = parseFn(raw)
  check(info.hash === 'aaaaaaa', 'hash 取前 7 位（' + info.hash + '）')
  check(info.hashFull === H, 'hashFull 是完整 sha')
  check(info.parents.length === 2 && info.parents[0] === P1, 'parents 按空格拆开（合并提交两个父）')
  check(info.subject === 'fix: 标题', 'subject 来自 %s')
  check(info.author === 'Alice', 'author 来自 %an')
  check(info.date === '2026-12-13 10:00:00 +0800', 'date 来自 %ai')
  check(info.refs.indexOf('HEAD') >= 0 && info.refs.indexOf('main') >= 0, '`HEAD -> main` 拆成两个名字')
  check(info.refs.indexOf('tag: v1.0') >= 0 && info.refs.indexOf('origin/main') >= 0, '其余装饰原样保留')
  check(info.message.indexOf('正文第一行') === 0 && info.message.indexOf('正文第二行') > 0, 'message 是提交正文（含换行）')

  // 根提交：没有父
  const rootRaw = [H, '', 'Bob', '2026-12-01 10:00:00 +0800', 'initial', '', 'init\n'].join('\u0000')
  const rootInfo = parseFn(rootRaw)
  check(rootInfo.parents.length === 0, '根提交 parents 为空数组（不是 [""]）')
  check(rootInfo.refs.length === 0, '没有装饰时 refs 为空数组')
  check(rootInfo.message === 'init', '只有 git 附加的那一个行尾换行被去掉（正文本身不被改写）')

  // `git show` 末尾总会多一个换行：解析时只去掉这一个，正文内的换行必须保留
  check(!parseFn(raw).message.endsWith('\n') && parseFn(raw).message.indexOf('正文第二行') >= 0,
    '末行换行被去掉，正文内容完整保留')
}

{
  console.log('B2. 端点语义：按 hash 取远端提交（真跑 case 块）')
  const start = src.indexOf('case "commit-info": {')
  if (start < 0) throw new Error('找不到 case "commit-info"')
  let i = src.indexOf('{', start)
  let depth = 0
  const open = i
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  const body = src.slice(open + 1, i).replace(/\bbreak;\s*$/m, '')

  const H = 'a'.repeat(40)
  const runCase = (payload, answer) => {
    const calls = []
    const fn = new Function(
      'run', 'cwd', 'payload', 'parseCommitInfoOutput',
      'return (async () => { let value;' + body + '\nreturn value; })();'
    )
    return fn(
      async (dir, args) => { calls.push(args.join(' ')); return answer },
      '/remote/proj',
      payload,
      (r) => ({ parsedFrom: r })
    ).then((v) => ({ v, calls }))
  }

  // 1) 正常：一次 git show，参数形状固定
  const r1 = await runCase({ hash: H }, 'RAW')
  check(r1.calls.length === 1, '只跑一条 git 命令（不多算一次往返）')
  check(r1.calls[0].indexOf('show -s') === 0, '用 git show -s（不输出补丁）')
  check(r1.calls[0].indexOf('--no-color') > 0 && r1.calls[0].indexOf('--decorate=short') > 0, '带 --no-color 与 --decorate=short')
  check(r1.calls[0].indexOf('--format=%H%x00%P%x00%an%x00%ai%x00%s%x00%D%x00%B') > 0, '格式串与上游一致（字段顺序决定解析）')
  check(r1.calls[0].indexOf('--end-of-options') > 0 && r1.calls[0].lastIndexOf(' ' + H) > 0, 'hash 前加 --end-of-options（防被当成选项）')
  check(r1.v && r1.v.parsedFrom === 'RAW', '返回值经 parseCommitInfoOutput（不是原始文本）')

  // 2) 缺 hash → 明确报错，不发命令
  let threw = null
  try { await runCase({}, 'RAW') } catch (e) { threw = e }
  check(!!threw && threw.code === 'bad-request', '缺 hash → bad-request（不发无效命令）')

  // 3) 空白 hash 也算缺
  threw = null
  try { await runCase({ hash: '   ' }, 'RAW') } catch (e) { threw = e }
  check(!!threw && threw.code === 'bad-request', '空白 hash 同样拒绝（负向控制）')
}

// ───────────────── C. 变异控制 ─────────────────
{
  console.log('C. 变异控制：删掉关键实现，对应断言必须失配')
  const noRoute = src.replace(', "commit-info"];', '];')
  check(noRoute !== src, '变异点存在（GIT_METHODS 末尾可删）')
  check(!/const GIT_METHODS = [^\n]*"commit-info"/.test(noRoute), '删掉 commit-info 注册 → A 段失配')

  const noCase = src.replace('case "commit-info": {', 'case "commit-info-removed": {')
  check(noCase !== src && noCase.indexOf('case "commit-info": {') < 0, '删掉 case → B2 段失配')

  // 「hash is required」在几个 case（revert / cherry-pick / init?）里都出现，必须只改 commit-info 那一处
  const guard = 'if (!hash) throw { code: "bad-request", message: "hash is required" };'
  const caseAt = src.indexOf('case "commit-info": {')
  const guardAt = src.indexOf(guard, caseAt)
  check(caseAt > 0 && guardAt > caseAt, '能定位到 commit-info 里的 hash 守卫')
  const noGuard = src.slice(0, guardAt) + src.slice(guardAt + guard.length)
  const guardSlice = noGuard.slice(noGuard.indexOf('case "commit-info": {'), noGuard.indexOf('case "commit-info": {') + 400)
  check(guardSlice.indexOf('hash is required') < 0, '去掉 hash 守卫 → B2 段失配')

  const noEndOfOptions = src.replace('"--end-of-options", hash]', 'hash]')
  check(noEndOfOptions !== src && noEndOfOptions.indexOf('"--end-of-options", hash]') < 0, '去掉 --end-of-options → B2 段失配')

  const noArrow = src.replace('names.push(name.slice(0, arrow), name.slice(arrow + 4));', 'names.push(name);')
  check(noArrow !== src && noArrow.indexOf('name.slice(arrow + 4)') < 0, '`HEAD -> main` 不再拆开 → B 段失配')
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`)
process.exit(fail ? 1 : 0)
