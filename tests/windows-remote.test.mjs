#!/usr/bin/env node
// Windows 远程支持：远端是 Windows（OpenSSH 服务，默认 shell = cmd.exe）时的文件 / 搜索 / 写入通道。
// 全部离线，不需要任何远端：
//   A. 脚本生成器 —— 把 `powershell -EncodedCommand` 的 base64 解回 UTF-16LE，断言 PowerShell 的形状；
//   B. 帧解析 —— grep 的「行号<TAB>路径<TAB>内容」；
//   C. 行为 —— 真实函数 + 假 runner（把连接的探测结果直接置为 Windows / POSIX，不走网络）；
//   D. 接线与文档 —— 每个远端命令点都有 Windows 分支，README 写明能力与已知限制；
//   E. 变异负向控制 —— 把修复点改回旧写法，上面的断言必须变红（否则它们只是「写得对」，不是「守得住」）。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(join(root, 'lib', 'index.js'), 'utf8')
const client = readFileSync(join(root, 'lib', 'client.js'), 'utf8')
const readmeZh = readFileSync(join(root, 'README.md'), 'utf8')
const readmeEn = readFileSync(join(root, 'README_EN.md'), 'utf8')

let pass = 0, fail = 0
const check = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) } }

const WIN_START = '// ===== Windows 远程支持 ====='
const WIN_END = '// ===== Windows 远程支持结束 ====='
const winBlock = (text) => {
  const a = text.indexOf(WIN_START)
  const b = text.indexOf(WIN_END)
  if (a < 0 || b <= a) throw new Error('Windows 远程支持整块没找到')
  return text.slice(a, b)
}
function grab(text, name) {
  const start = text.indexOf(name)
  if (start < 0) throw new Error(name + ' not found')
  let depth = 0
  let i = text.indexOf('{', start)
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') { depth--; if (depth === 0) break }
  }
  return text.slice(start, i + 1)
}
const pickIn = (text, re) => { const m = text.match(re); if (!m) throw new Error('missing ' + re); return m[0] }

/** 把生成器产出的命令行解回 PowerShell 源码；不是这个形状就返回 null。 */
const decode = (cmd) => {
  const m = /^powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ([A-Za-z0-9+/=]+)$/.exec(String(cmd))
  return m ? Buffer.from(m[1], 'base64').toString('utf16le') : null
}
const OK = (stdout) => ({ ok: true, exitCode: 0, stdout, stderr: '', truncated: false })
/** 直接写入探测结果：subprocess 必须非空，isWinRemote 才会查缓存。 */
const forcePlatform = (api, p, win) => {
  api.winRemoteState.subprocess = {}
  api.winRemoteState.cache.set(api.profileKey(p), win)
}

// 占位符（公开产物里不出现真实主机 / 账号 / 路径）
const P = { id: 'p1', name: 'win-a', host: 'win-a.example.com', port: 22, user: 'user', authMethod: 'key', keyPath: '/k', remoteRoot: '~' }
const P2 = Object.assign({}, P, { id: 'p2', name: 'posix-a', host: 'posix-a.example.com' })
const PATH = String.raw`C:\work\it's here\报告 1.txt`

/** 真实源码的沙箱：Windows 整块 helper + 这些函数真实引用到的模块级依赖。runRemote 是注入的假出口。 */
function makeApi(text, runRemoteImpl) {
  const code = [
    winBlock(text),
    pickIn(text, /const MAX_BYTES = [^;]+;/),
    pickIn(text, /const TREE_CACHE_TTL_MS = [^;]+;/),
    pickIn(text, /const TREE_CACHE_MAX = [^;]+;/),
    pickIn(text, /const REF_EXCLUDED_DIRS = new Set\(\[[\s\S]*?\]\);/),
    pickIn(text, /const REF_MAX_ENTRIES = \d+;/),
    pickIn(text, /const REF_INDEX_FIND_MAXDEPTH = \d+;/),
    pickIn(text, /const REMOTE_SEARCH_SKIP_DIRS = new Set\(\[[\s\S]*?\]\);/),
    'const cacheEpochs = new Map(); const treeCache = new Map(); const sessions = new Map();',
    'const readCache = new Map(); const bytesCache = new Map(); const gitStatusCache = new Map();',
    'const gitDiscoveryCache = new Map(); const remoteHomeCache = new Map();',
    grab(text, 'function shellQuote'), grab(text, 'function shellQuotePath'),
    grab(text, 'function profileKey'), grab(text, 'function cacheEpoch'), grab(text, 'function bumpCacheEpoch'),
    grab(text, 'function lruGet'), grab(text, 'function lruPut'),
    grab(text, 'function collectFindEntries'), grab(text, 'function sortFindEntries'),
    grab(text, 'async function remoteListDir'), grab(text, 'async function remoteGrep'),
    grab(text, 'async function remoteSyncDown'), grab(text, 'async function remoteSyncUp'),
    grab(text, 'function dropProfileRuntime(oldProfile)'),
    'return { winRemoteState, isWinRemote, forgetWinRemote, parseWinGrepLine, psq, psTargetExpr, psWalkPrefix, psStrictPrefix,' +
      ' winListScript, winBatchListScript, winStatReadScript, winWriteFullScript, winWriteAppendScript, winSizeOfScript, winTestExistsScript,' +
      ' winMkdirP, winMkdirStrict, winMv, winRmRf, winNoclobberCreate, winGlobScript, winGrepScript, winRefIndexScript, winHomeScript,' +
      ' winFetchBytesScript, remoteListDir, remoteGrep, remoteSyncDown, remoteSyncUp, dropProfileRuntime, profileKey };'
  ].join('\n')
  return new Function('runRemote', code)(runRemoteImpl || (async () => ({ ok: false })))
}

/** 真实 runPooled + 假的一次性连接出口：Windows 分支应该直接走 runRemote，不碰池化会话。 */
async function pooledWinBranch(text) {
  const code = [
    winBlock(text), grab(text, 'function profileKey'),
    grab(text, 'function abortError'), grab(text, 'function withTimeout'),
    grab(text, 'async function runPooled'), grab(text, 'function settleWithin'),
  ].join('\n')
  const rec = { seen: [], created: 0 }
  rec.subprocess = {}
  const rp = new Function('resolveTimeoutMs', 'subprocess', 'runRemote', 'getSession',
    code + '\nreturn { runPooled, winRemoteState, profileKey };')(
    (ms) => (ms === 0 ? 0 : (ms > 0 ? ms : 120000)),
    rec.subprocess,
    async (...a) => { rec.seen.push(a); return OK('one-shot') },
    () => { rec.created++; throw new Error('池化会话不应被创建') })
  rp.winRemoteState.subprocess = rec.subprocess
  rp.winRemoteState.cache.set(rp.profileKey(P), true)
  const ac = new AbortController()
  rec.signal = ac.signal
  rec.out = await rp.runPooled(P, 'ping', 'stdin-data', 4096, true, 5000, 'git', ac.signal)
  return rec
}

const gen = makeApi(src)
const gens = {
  list: gen.winListScript('~/Desktop'),
  listDrive: gen.winListScript(String.raw`C:\work`),
  batch: gen.winBatchListScript([String.raw`C:\a`, '~/b']),
  stat: gen.winStatReadScript(PATH, 'stat'),
  read: gen.winStatReadScript(PATH, 'read'),
  page: gen.winStatReadScript(PATH, 'page', 131072, 131072),
  write: gen.winWriteFullScript(PATH, 64),
  append: gen.winWriteAppendScript(PATH, 64),
  size: gen.winSizeOfScript(PATH),
  exists: gen.winTestExistsScript(PATH),
  mkdirP: gen.winMkdirP(PATH),
  mkdirStrict: gen.winMkdirStrict(PATH),
  mv: gen.winMv(PATH, String.raw`C:\dst`),
  rm: gen.winRmRf(PATH),
  noclobber: gen.winNoclobberCreate(PATH),
  glob: gen.winGlobScript(String.raw`C:\work`, '*.md', { pruneNoise: true, max: 50, depth: 3 }),
  globRel: gen.winGlobScript(String.raw`C:\work`, '*.md', { relative: true }),
  grep: gen.winGrepScript(String.raw`C:\work`, 'needle', { include: '*.md', max: 20 }),
  grepIC: gen.winGrepScript(String.raw`C:\work`, 'needle', { ignoreCase: true }),
  ref: gen.winRefIndexScript('~/proj'),
  home: gen.winHomeScript(),
  fetch: gen.winFetchBytesScript(PATH, 1024),
}
const decoded = Object.fromEntries(Object.entries(gens).map(([k, v]) => [k, decode(v)]))
const D = (k) => decoded[k]

// ───────────────────────── A. 脚本生成器 ─────────────────────────
console.log('A. 脚本生成器（powershell -EncodedCommand 的形状）')
check(Object.values(decoded).every(Boolean),
  'A1 每个脚本都是 powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand <纯 base64>（' + Object.keys(decoded).length + ' 个）')
check(!gens.read.includes("it's") && !gens.read.includes('报告') && gens.read.length < 4000,
  'A2 命令行里不出现原始路径：引号与中文都在 base64 里，不受 cmd / ssh 两层引号与代码页影响')
check(Object.values(decoded).every((d) => d.startsWith("$ProgressPreference='SilentlyContinue';")),
  'A3 每个脚本都以 $ProgressPreference=SilentlyContinue 开头（首次加载模块的 CLIXML 进度不写进 stderr）')
check(Object.values(decoded).every((d) => !d.includes('\uFFFD')), 'A4 base64 → UTF-16LE 解码无乱码')
check(D('read').includes(String.raw`'C:\work\it''s here\报告 1.txt'`), "A5 psq：路径里的单引号翻倍（' → ''），其余原样")
check(!D('read').includes(String.raw`'C:\work\it's here`), 'A5b 不存在未翻倍的单引号')

{
  const expr = (t) => /\$t=([^;]+);/.exec(decode(gen.winListScript(t)))[1]
  check(expr('~') === '$env:USERPROFILE' && expr('~/') === '$env:USERPROFILE' && expr('~\\') === '$env:USERPROFILE' && expr('') === '$env:USERPROFILE',
    'A6a 裸 ~ → $env:USERPROFILE')
  check(expr('~/Desktop') === "($env:USERPROFILE+'\\Desktop')", 'A6b ~/Desktop → <USERPROFILE>\\Desktop（保留分隔符）')
  check(expr(String.raw`~\Desktop`) === "($env:USERPROFILE+'\\Desktop')", 'A6c ~\\Desktop → <USERPROFILE>\\Desktop')
  check(expr('~/a/b') === "($env:USERPROFILE+'\\a/b')", 'A6d 多级 ~ 路径同样保留分隔符')
  check(expr(String.raw`C:\work`) === String.raw`'C:\work'`, 'A6e 盘符绝对路径按字面量')
  check(expr(String.raw`\\srv\share\x`) === String.raw`'\\srv\share\x'`, 'A6f UNC 路径按字面量')
  check(expr('Desktop') === "'Desktop'", 'A6g 相对路径按字面量（由远端 shell 的当前目录解析）')
}
check(D('list').includes("if(-not (Test-Path -LiteralPath $t -PathType Container)){ [Console]::Out.Write('__DSH_ERR__ cannot cd'+[char]10); exit 1 }") &&
  D('list').includes('Get-ChildItem -LiteralPath $t -Force') &&
  D('list').includes("$k+[char]9+$_.Name+[char]9+$s+[char]10") &&
  D('list').includes("if($_.PSIsContainer){$k='d'; $s=''}"),
  'A7 列目录帧：d/f + 名字 + 字节数、目录大小留空、进不去回 __DSH_ERR__ cannot cd（与 find -printf 同构）')
check(D('batch').includes(String.raw`'__DSH_LVL__'+'C:\a'+[char]10`) &&
  D('batch').includes("'__DSH_LVL__'+($env:USERPROFILE+'\\b')+[char]10") && D('batch').includes("'__DSH_LVLERR__'+[char]10"),
  'A8 批量列举：每层先回显 __DSH_LVL__<路径>，进不去的层回 __DSH_LVLERR__（与 POSIX 分支同构）')
check(D('stat').includes("'__DSH_ST__'+$it.Length+':'+$mt+[char]10") && D('stat').includes('LastWriteTimeUtc.Ticks') && !D('stat').includes('OpenRead'),
  'A9a stat 帧：首行 __DSH_ST__<size>:<mtime 秒>，不带载荷')
check(D('read').includes('[IO.File]::OpenRead(') && D('read').includes('[Convert]::ToBase64String($b)') &&
  D('read').includes('[Math]::Min([long]$it.Length,4194304L)'),
  'A9b read 帧：base64 载荷，最多 MAX_BYTES')
check(D('page').includes("$start=131072L") && D('page').includes("$fs.Seek($start,'Begin')") && D('page').includes('131072L'),
  'A9c page 帧：Seek + Read 分页')
check(D('stat').includes("'__DSH_ST__ERR:'+($_.Exception.Message -replace '[\\r\\n]',' ')"),
  'A9d 读不到文件：回 __DSH_ST__ERR:<异常信息>（单行）')
check(D('stat').includes("catch [System.Management.Automation.ItemNotFoundException]{ [Console]::Out.Write('__DSH_ST__ERR:no such file or directory'+[char]10); exit 1 }"),
  'A9e 路径不存在：按异常类型给固定的英文标记（与界面语言无关），保存新文件时才认得出「新文件」')
check(D('write').includes('$n=64L;') && D('write').includes('[Console]::OpenStandardInput()') &&
  D('write').includes('[Convert]::FromBase64String([Text.Encoding]::ASCII.GetString($ms.ToArray()).TrimEnd())') &&
  D('write').includes('[IO.File]::WriteAllBytes('), 'A10a 覆盖写：按声明的 base64 长度从 stdin 读（不等 EOF）→ WriteAllBytes')
check(!D('write').includes('ReadToEnd') && /while\(\$n -gt 0\)\{ \$r=\$si\.Read\(\$buf,0,\[int\]\[Math\]::Min\(\$buf\.Length,\$n\)\); if\(\$r -le 0\)\{ break \}/.test(D('write')) &&
  D('write').includes("stdin closed early: got '") && /__dshe \$_\.Exception\.Message; exit 1 \};exit 0/.test(D('write')),
  'A10a2 读不够就明确报错（不静默写出半截文件），读到的 base64 解码后写入')
check(D('append').includes('$n=64L;') && D('append').includes('[IO.FileMode]::Append'), 'A10b 追加写同样按声明长度读，用 FileMode Append')
check(D('mkdirP').includes('New-Item -ItemType Directory -Force -Path') && D('mkdirStrict').includes('New-Item -ItemType Directory -Path') &&
  !D('mkdirStrict').includes('-Force'), 'A11 mkdir -p 带 -Force、严格 mkdir 不带')
check(D('rm').includes("if(Test-Path -LiteralPath 'C:\\work\\it''s here\\报告 1.txt'){ try{ Remove-Item -LiteralPath ") &&
  D('rm').includes('-Recurse -Force'), 'A12 rm -rf：不存在视为成功')
check(D('mv').includes('Move-Item -LiteralPath ') && D('mv').includes("$d='C:\\dst'") && D('mv').includes('-Destination $d -Force') &&
  D('mv').includes('Split-Path -Parent $d'), 'A13 mv：自动补父目录、目标已存在时覆盖')
check(D('noclobber').includes('[IO.FileMode]::CreateNew'), 'A14 noclobber 建空文件用 CreateNew（已存在必失败）')
check(D('size').includes('(Get-Item -LiteralPath ') && D('size').includes(').Length)') && D('exists').includes('exit 0 } else { exit 1 }'),
  'A15 wc -c / test -e 的等价物')
check(D('glob').includes('-like $pat') && D('glob').includes('$max=50; $depth=3') && D('glob').includes("'node_modules'") &&
  D('glob').includes('Get-ChildItem -LiteralPath $dir') && D('glob').includes('$n -ge $max') && D('glob').includes('$d -lt $depth'),
  'A16a glob：-like 匹配、噪声目录剪枝、条数 / 深度上限、字面量路径')
// 2.4.53：相对路径改成**按名字逐层拼**（Emit 收第二个参数、Walk 带 $prefix）。旧写法
// `$i.FullName.Substring($root.Length)` 在根是 8.3 短路径（C:\Users\ADMINI~1\…）时会留下垃圾前缀，
// @ 引用就指向不存在的目录 —— 真实 repo 之外无法从字符串断言发现，故这里同时钉住「不再用 Substring」。
check(D('globRel').includes('function Emit($i,$r)') && D('globRel').includes('$prefix') &&
  D('globRel').includes("$child=$i.Name; if($prefix){ $child=$prefix+'/'+$i.Name }") &&
  !D('globRel').includes('Substring($root.Length)'),
  'A16b relative 时按名字逐层拼相对路径（不再 Substring 根前缀）')
check(D('grep').includes("Select-String -LiteralPath $_.FullName -Pattern 'needle' -CaseSensitive") && !D('grep').includes('Select-String -Path '),
  'A17a grep 用 -LiteralPath（文件名里的 [ ] * ? 不被当成通配符），默认区分大小写')
check(!D('grepIC').includes('-CaseSensitive'), 'A17b ignoreCase 时不加 -CaseSensitive')
check(D('grep').includes("(''+$x.LineNumber)+[char]9+($x.Path -replace '\\\\','/')+[char]9+$x.Line+[char]10"),
  'A17c grep 输出帧：行号<TAB>路径（反斜杠归一成 /）<TAB>内容')
check(D('grep').includes("$inc='*.md'") && D('grep').includes("$inc -eq '' -or $_.Name -like $inc") && D('grep').includes('$max=20'),
  'A17d grep：include 过滤与条数上限')
check(D('ref').includes('$cap=20001') && D('ref').includes('$d -lt 3') && D('ref').includes("'.git'") &&
  D('ref').includes("($env:USERPROFILE+'\\proj')"), 'A18 @引用索引：条数封顶 + 深度上限 + 排除目录')
check(D('home').includes('[Console]::Out.Write($env:USERPROFILE); exit 0'), 'A19a home：USERPROFILE 无换行输出')
check(D('fetch').includes('-gt 1024L') && D('fetch').includes("'__DSH_ST__ERR:file too large ('+$it.Length+' bytes; limit 1024 bytes)'"),
  'A19b 取整文件字节：超限先回 ERR 帧，带真实字节数与上限')
{
  const fallback = decode(gen.winFetchBytesScript(PATH, 'abc'))
  const neg = decode(gen.winStatReadScript(PATH, 'page', -5, '2048'))
  const frac = decode(gen.winStatReadScript(PATH, 'page', '4096.9', 4096))
  check(fallback.includes(',4194304L)') && !/limit abc/.test(fallback), 'A20a 非法的 limit 回落到 MAX_BYTES')
  check(neg.includes('$start=0L') && neg.includes('2048L'), 'A20b 负 offset 归零、页大小取整')
  check(frac.includes('$start=4096L'), 'A20c offset 向下取整（不拼出小数字面量）')
}
{
  const bare = Object.entries(decoded).filter(([, d]) => d.includes('}catch{ exit 1 }')).map(([k]) => k)
  const orphan = Object.entries(decoded).filter(([, d]) => d.includes('__dshe $_') && !d.includes('function __dshe(')).map(([k]) => k)
  check(bare.length === 0, 'A21a 没有「只回 exit 1」的 catch（异常信息要带到 stderr）：' + (bare.join(',') || '无'))
  check(orphan.length === 0, 'A21b 调用 __dshe 的脚本都定义了它：' + (orphan.join(',') || '无'))
  check(D('write').includes('[Text.Encoding]::UTF8.GetBytes([string]$m)') && D('write').includes('$o=[Console]::OpenStandardError(); $o.Write($b,0,$b.Length)'),
    'A21c 异常信息按 UTF-8 字节直接写标准错误（不受控制台代码页影响）')
  const chained = Object.entries(decoded).filter(([, d]) => /\]\:\:\w+\(\)\./.test(d)).map(([k]) => k)
  check(chained.length === 0, 'A21d 脚本里的 .NET 调用先赋给变量再调用（不写「静态方法().成员」链，旧引擎上更稳妥）：' + (chained.join(',') || '无'))
}

// ───────────────────────── B. 帧解析 ─────────────────────────
console.log('\nB. grep 帧解析（行号<TAB>路径<TAB>内容）')
{
  const hit = gen.parseWinGrepLine('3\tC:/work/bracket[1].txt\tneedle: with: colons')
  check(!!hit && hit.file === 'C:/work/bracket[1].txt' && hit.line === 3 && hit.content === 'needle: with: colons',
    'B1 盘符路径、方括号、内容里的冒号都各就各位')
  const tab = gen.parseWinGrepLine('1\tC:\\a.txt\tx\ty')
  check(!!tab && tab.file === 'C:\\a.txt' && tab.content === 'x\ty', 'B2 内容里的 TAB 原样保留')
  check(gen.parseWinGrepLine('') === null && gen.parseWinGrepLine('abc') === null &&
    gen.parseWinGrepLine('7\tC:\\only') === null && gen.parseWinGrepLine('x\tp\tc') === null,
    'B3 形状不对的行（空 / 无 TAB / 缺第二段 / 行号非数字）→ null')
}

// ───────────────────────── C. 行为 ─────────────────────────
console.log('\nC. 真实函数 + 假 runner')
{
  const api = makeApi(src)
  forcePlatform(api, P, true)
  let cmd = ''
  const out = await api.remoteListDir(async (p, c) => { cmd = c; return OK('f\tb.txt\t10\nd\tsub\t\n') }, P, '~/Desktop')
  check(!!decode(cmd) && decode(cmd).includes("($env:USERPROFILE+'\\Desktop')"), 'C1 ~/Desktop 走 PowerShell 列目录，拼出 <USERPROFILE>\\Desktop')
  check(out.ok === true && out.entries.length === 2 && out.entries[0].name === 'sub' && out.entries[0].type === 'directory' &&
    out.entries[1].name === 'b.txt' && out.entries[1].size === 10, 'C2 输出帧按 POSIX 分支的解析器读出，目录在前')

  const gCalls = []
  const gOut = '3\tC:/work/bracket[1].txt\tneedle: with: colons\n2\tC:/work/中文.txt\t中文 needle\n'
  const g = await api.remoteGrep(async (p, c) => { gCalls.push(c); return OK(gOut) }, P, 'needle', String.raw`C:\work`, {})
  const gDec = decode(gCalls[0])
  check(!!gDec && gDec.includes('Select-String -LiteralPath') && gDec.includes("$root='C:\\work'"), 'C3 Windows 远程的 grep 命令是 Select-String')
  check(g.ok === true && g.matches.length === 2 && g.matches[0].file === 'C:/work/bracket[1].txt' && g.matches[0].line === 3 &&
    g.matches[0].content === 'needle: with: colons' && g.matches[1].file === 'C:/work/中文.txt' && g.matches[1].line === 2 &&
    g.matches[1].content === '中文 needle' && g.truncated === false,
    'C4 文件名、行号、内容都解析正确（盘符冒号不再把路径截断）')
  const gEmpty = await api.remoteGrep(async () => OK(''), P, 'nothing', String.raw`C:\work`, {})
  check(gEmpty.ok === true && gEmpty.matches.length === 0 && gEmpty.error === '', 'C5 无匹配 = 空结果（与 grep 空输出语义一致）')
  const gCut = await api.remoteGrep(async () => OK(gOut), P, 'needle', String.raw`C:\work`, { maxResults: 1 })
  check(gCut.matches.length === 1 && gCut.truncated === true, 'C6 超过 maxResults → 截断并标记 truncated')
  let gCmd = ''
  await api.remoteGrep(async (p, c) => { gCmd = c; return OK('') }, P, 'needle', String.raw`C:\work`, { ignoreCase: true, include: '*.md' })
  check(decode(gCmd).includes("$inc='*.md'") && !decode(gCmd).includes('-CaseSensitive'), 'C7 ignoreCase / include 传到脚本里')
}
{
  const api = makeApi(src)
  forcePlatform(api, P2, false)
  let c1 = '', c2 = ''
  await api.remoteGrep(async (p, c) => { c1 = c; return OK('') }, P2, 'needle', '/work', {})
  await api.remoteListDir(async (p, c) => { c2 = c; return OK('') }, P2, '/work')
  check(c1.startsWith('grep -rnIE') && c1.includes("-- 'needle' '/work'"), 'C8 探测为 POSIX 的连接：grep 命令与加 Windows 分支之前逐字相同')
  check(c2.includes('find . -maxdepth 1 -mindepth 1 -printf') && !c2.includes('powershell'), 'C9 探测为 POSIX 的连接：列目录命令与加 Windows 分支之前逐字相同')
}
{
  console.log('\nC10–C12. 平台探测（isWinRemote）')
  let impl = async () => ({ ok: false, exitCode: 255, stdout: '', stderr: 'ssh: connect to host: timed out' })
  let probes = 0
  const api = makeApi(src, async (...a) => { probes++; return impl(...a) })
  api.winRemoteState.subprocess = {}
  const kP = api.profileKey(P)
  const kQ = api.profileKey(P2)
  check((await api.isWinRemote(P)) === false && !api.winRemoteState.cache.has(kP), 'C10 探测失败（连不上 / 认证没过 / 超时）→ false 且不缓存')
  impl = async () => ({ ok: true, exitCode: 0, stdout: '__DSH_PROBE__Windows_NT__\r\n', stderr: '' })
  check((await api.isWinRemote(P)) === true && api.winRemoteState.cache.get(kP) === true, 'C11a 探测成功是 Windows → 缓存 true')
  const n1 = probes
  await api.isWinRemote(P)
  check(probes === n1, 'C11b 已缓存 → 不再探测')
  impl = async () => ({ ok: true, exitCode: 0, stdout: '__DSH_PROBE__%OS%__\n', stderr: '' })
  check((await api.isWinRemote(P2)) === false && api.winRemoteState.cache.get(kQ) === false, 'C11c 探测成功是 POSIX（%OS% 原样输出）→ 缓存 false')
  api.forgetWinRemote(P)
  impl = async () => ({ ok: true, exitCode: 0, stdout: '__DSH_PROBE__Windows_NT__', stderr: '' })
  const n2 = probes
  check((await api.isWinRemote(P)) === true && probes === n2 + 1, 'C11d forgetWinRemote 之后重新探测')
  const P3 = Object.assign({}, P, { id: 'p3' })
  const n3 = probes
  const both = await Promise.all([api.isWinRemote(P3), api.isWinRemote(P3)])
  check(both[0] === true && both[1] === true && probes === n3 + 1, 'C11e 同一连接并发探测合并为一次')
  api.forgetWinRemote(P)
  let last = null
  impl = async (...a) => { last = a; return { ok: true, exitCode: 0, stdout: '__DSH_PROBE__Windows_NT__', stderr: '' } }
  await api.isWinRemote(P)
  check(!!last && last[2] === 'echo __DSH_PROBE__%OS%__' && last[3] === undefined && last[4] === 4096 && last[5] === undefined && last[6] === 10000,
    'C11f 探针命令 echo __DSH_PROBE__%OS%__，10 秒超时，不带 extraOpts')
  check(api.winRemoteState.inflight.size === 0, 'C11g 探测结束后 in-flight 表清空')
}
{
  const bare = makeApi(src)
  check((await bare.isWinRemote(P)) === false && bare.winRemoteState.cache.size === 0, 'C12 没有 subprocess 时 isWinRemote 恒为 false 且不缓存')
}
{
  const r = await pooledWinBranch(src)
  const a = r.seen[0]
  check(r.seen.length === 1 && a[0] === r.subprocess && a[1] === P && a[2] === 'ping' && a[3] === 'stdin-data' &&
    a[4] === 4096 && a[5] === undefined && a[6] === 5000 && a[7] === r.signal,
    'C13 Windows 远程：runPooled 把命令原样交给一次性 runRemote，timeout 与 signal 透传')
  check(r.created === 0 && r.out.ok === true && r.out.stdout === 'one-shot', 'C14 不建池化会话；返回形状与池化路径一致')
}
{
  const api = makeApi(src)
  forcePlatform(api, P, true)
  let calls = 0
  const runner = async () => { calls++; return OK('') }
  const d = await api.remoteSyncDown({}, runner, P, String.raw`C:\r`, String.raw`C:\m`, {})
  const u = await api.remoteSyncUp({}, P, String.raw`C:\r`, String.raw`C:\m`, {})
  check(d.ok === false && /Windows 远程暂不支持 sync/.test(d.error) && /GNU tar/.test(d.error) && !/本地补丁/.test(d.error),
    'C15a Windows 远程上 sync 被显式拒绝，文案说明原因')
  check(u.ok === false && /Windows 远程暂不支持 push/.test(u.error) && /remote_ssh_write/.test(u.error), 'C15b push 同样被显式拒绝，并给出替代路径')
  check(calls === 0, 'C15c 被拒绝时不发出任何远端命令（不做半吊子同步）')
  api.winRemoteState.cache.set(api.profileKey(P), true)
  api.dropProfileRuntime(P)
  check(!api.winRemoteState.cache.has(api.profileKey(P)), 'C16 dropProfileRuntime 清掉平台探测缓存（连接身份可能换了一种系统）')
}
{
  const i = client.indexOf('if (c === "/" || c === "~") return p;')
  check(i > 0 && client.includes(String.raw`if (/^[A-Za-z]:[\\/]/.test(String(p))) return p;`),
    'C17 ops 对话框的路径解析：盘符绝对路径不拼接（与 / 和 ~ 同等对待）')
}

// ───────────────────────── D. 接线与文档 ─────────────────────────
console.log('\nD. 接线与文档')
const winCalls = (src.match(/isWinRemote\(/g) || []).length
  check(winCalls === 35 && grab(src, 'async function transferFile').includes('isWinRemote(profile)'),
    'D1 isWinRemote( 出现 35 次（定义 1 + 命令点 26 + 补漏 6 + 单文件传输 1 + 2.4.70 typed search 1），实际 ' + winCalls)
{
  const rp = grab(src, 'async function remoteReadFile')
  check(rp.includes('buildStatCommand(path, win)') && rp.includes('buildReadCommand(path, isRaw, win)') && rp.includes('buildReadCommand(path, false, win)'),
    'D2 读路径：stat 复验 / 合并读 / raw 失败重读都带 win')
  const wf = grab(src, 'async function remoteWriteFile')
  const wc = grab(src, 'async function remoteWriteFileChunked')
  check(wf.includes('winPutBytes(runner, winRemoteState.subprocess, p, path, { buf: Buffer.from(c, "utf8") })') &&
    wc.includes('winPutBytes(runner, winRemoteState.subprocess, p, path, { buf: buf })') && !/win \?/.test(wc),
    'D3 写路径：remoteWriteFile / remoteWriteFileChunked 在 Windows 上都交给 winPutBytes（小块 stdin，大块 scp，回退分块）')
  const gl = grab(src, 'async function remoteGlob')
  const gp = grab(src, 'async function remoteGrep')
  check(gl.includes('winGlobScript(') && gl.includes('opts.timeoutMs)') && gp.includes('winGrepScript(') && gp.includes('parseWinGrepLine(line)'),
    'D4 搜索：glob / grep 有 Windows 分支，命令级超时照样传下去')
  check(grab(src, 'function refIndexCommand').includes('winRefIndexScript(root)') && src.includes('refIndexCommand(root, await isWinRemote(profile))'),
    'D5 @引用索引有 Windows 分支')
  check(src.includes('winFetchBytesScript(remotePath, limit) : buildFetchBytesCommand(remotePath, limit)'),
    'D6 媒体字节的单往返帧有 Windows 分支（字节缓存 / ETag 逻辑照常复用）')
  check(src.includes('setWinRemoteSubprocess(subprocess);'), 'D7 apply() 把 subprocess 交给平台探测')
  check(grab(src, 'async function remoteHomeDir').includes(String.raw`winHomeScript() : 'printf %s "$HOME"`), 'D8 远端 home 有 Windows 分支')
  check(grab(src, 'function dropProfileRuntime(oldProfile)').includes('forgetWinRemote(oldProfile);'), 'D9 连接身份变了就清平台探测缓存')
  for (const name of ['winTestExistsScript(', 'winMkdirStrict(', 'winNoclobberCreate(', 'winMv(', 'winRmRf(', 'winMkdirP(']) {
    const n = src.split(name).length - 1 - 1 // 减去定义本身
    check(n >= 1, 'D10 ' + name + ' 在命令点被用到 ' + n + ' 处（重命名 / 删除 / 新建目录 / 新建文件 / 上传 / 写回 / 模型工具）')
  }
  check((src.match(/(winMkdirP|winRmRf|winMv)\([^)\n]*\)[^\n]*tc\.signal\)/g) || []).length === 3,
    'D11 模型工具的 mkdir / rm / mv 在 Windows 分支上仍然把 tc.signal 传下去')
  const names = [...winBlock(src).matchAll(/^function ([A-Za-z0-9_]+)\(/gm)].map((m) => m[1])
  const dead = names.filter((n) => src.split(n + '(').length - 1 <= 1)
  check(dead.length === 0, 'D12 没有只定义、不调用的 Windows helper（' + names.length + ' 个全部在用）：' + (dead.join(',') || '无'))
  check(!src.includes('win-patch') && !src.includes('本地补丁') && !client.includes('win-patch'), 'D13 源码里没有补丁标记 /「本地补丁」字样')
}
check(readmeZh.includes('| 远端操作系统 | **Windows**（OpenSSH 服务，默认 shell = cmd.exe） |') &&
  readmeEn.includes('| Remote OS | **Windows** (OpenSSH server, default shell = cmd.exe) |'),
  'D14 README 中英文的兼容表各有一行 Windows 远程（能力与限制写全）')
check(readmeZh.includes('Windows 远程上「同步 / 推送」被拒绝') && readmeEn.includes('"Sync" / "push" is refused on a Windows remote'),
  'D15 README 中英文的故障排查写明 sync / push 与 Git 面板未适配')
check(readmeZh.includes('默认 shell 是 PowerShell') && readmeEn.includes('default shell is PowerShell'),
  'D16 README 写明只识别默认 shell 为 cmd.exe 的远端')
{
  const pairs = [['`sync` / `push`', '`sync` / `push`'], ['Git 面板', 'Git panel'], ['一次性连接', 'one-shot connection']]
  for (const [zh, en] of pairs) check(readmeZh.includes(zh) && readmeEn.includes(en), 'D17 已知限制如实写进 README：' + zh)
}
check(readmeZh.includes('## ❤️ 七夕快乐') && readmeEn.includes('## ❤️ Happy Qixi'), 'D18 README 的七夕段落原样保留')

// ───────────────────────── E. 变异负向控制 ─────────────────────────
console.log('\nE. 变异负向控制（把修复点改回旧写法，对应断言必须变红）')
async function mustGoRed(label, mutate, probe) {
  const mutated = mutate(src)
  if (mutated === src) { check(false, label + '（变异没有命中源码）'); return }
  let alive = false
  try { alive = await probe(mutated) } catch (e) { alive = false }
  check(alive === false, label)
}
await mustGoRed('E1 ~/x 拼接改回「只去 ~、不补分隔符」→ C1 变红',
  (t) => t.replace(String.raw`psq("\\" + t.slice(2).replace(/^[\\/]+/, ""))`, 'psq(t.slice(2))'),
  async (m) => {
    const api = makeApi(m)
    forcePlatform(api, P, true)
    let c = ''
    await api.remoteListDir(async (p, x) => { c = x; return OK('') }, P, '~/Desktop')
    const d = decode(c)
    return !!d && d.includes("($env:USERPROFILE+'\\Desktop')")
  })
await mustGoRed('E2 grep 不再按 Windows 帧解析 → C4 变红',
  (t) => t.replace('    win = true;\n    cmd = winGrepScript(', '    cmd = winGrepScript('),
  async (m) => {
    const api = makeApi(m)
    forcePlatform(api, P, true)
    const g = await api.remoteGrep(async () => OK('3\tC:/work/bracket[1].txt\tneedle'), P, 'needle', String.raw`C:\work`, {})
    return !!g.matches[0] && g.matches[0].file === 'C:/work/bracket[1].txt' && g.matches[0].line === 3
  })
await mustGoRed('E3 探测失败又缓存了 → C10 变红',
  (t) => t.replace('      if (!r || !r.ok) return false;\n', ''),
  async (m) => {
    const api = makeApi(m, async () => ({ ok: false, exitCode: 255, stdout: '', stderr: 'x' }))
    api.winRemoteState.subprocess = {}
    await api.isWinRemote(P)
    return !api.winRemoteState.cache.has(api.profileKey(P))
  })
await mustGoRed('E4 grep 改回 -Path → A17a 变红',
  (t) => t.replace('Select-String -LiteralPath $_.FullName', 'Select-String -Path $_.FullName'),
  (m) => decode(makeApi(m).winGrepScript(String.raw`C:\work`, 'n', {})).includes('Select-String -LiteralPath'))
await mustGoRed('E5 去掉 $ProgressPreference → A3 变红',
  (t) => t.replace('"$ProgressPreference=\'SilentlyContinue\';[Console]::OutputEncoding', '"[Console]::OutputEncoding'),
  (m) => decode(makeApi(m).winHomeScript()).startsWith("$ProgressPreference='SilentlyContinue';"))
await mustGoRed('E6 dropProfileRuntime 不清探测缓存 → C16 变红',
  (t) => t.replace('    forgetWinRemote(oldProfile); // 新身份可能是另一种远端系统，平台探测结果作废\n', ''),
  (m) => {
    const api = makeApi(m)
    forcePlatform(api, P, true)
    api.dropProfileRuntime(P)
    return !api.winRemoteState.cache.has(api.profileKey(P))
  })
await mustGoRed('E7 Windows 分支丢了 signal → C13 变红',
  (t) => t.replace('resolveTimeoutMs(timeoutMs), signal);', 'resolveTimeoutMs(timeoutMs));'),
  async (m) => { const r = await pooledWinBranch(m); return !!r.seen[0] && r.seen[0][7] === r.signal })

console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败')
process.exit(fail ? 1 : 0)
