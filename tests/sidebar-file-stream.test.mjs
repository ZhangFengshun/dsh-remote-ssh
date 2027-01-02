// /sidebar/file 本地分支：大文件流式下发 + Range（HTTP 206）回归测试
//
// 背景（bug）：本插件以 kind:"exact" 接管了 better-sidebar 的 `/sidebar/file`，本地分支却仍用
// `readFile` 整块读入内存并写死 `info.size > 20 * 1024 * 1024 → 400 "not a file or too large"`。
// 装了本插件后，本地工作区里超过 20MB 的文件（典型：40MB 的 90 秒 MP4 样片）在侧边栏里直接
// 400 下载/预览失败；而 better-sidebar 自己的本地实现是流式 + Range、没有大小上限。
//
// 覆盖：
//   A. 纯函数 byteRangeOf 真值表（与 better-sidebar 的语义一致）
//   B. 真实 HTTP 服务器 + 真实 ServerResponse + 真实处理器（源码切片）：
//      - 42,581,130 字节（≈40.6MB）的 MP4：整文件 200 字节级一致；全程不调用 readFile（不走整块读）
//      - Range：首段 / 中段 / 尾段 / 后缀 / 开区间 / 越界截断 / 单字节 / 多段与畸形头退回 200 / 越界与空文件 416
//      - 响应头：content-type、accept-ranges、content-length、防嗅探等；文档类带沙箱 CSP；download=1 带附件名
//      - 客户端中途断开不会产生未处理异常，后续请求照常
//   C. 接线断言：本地分支不再有 20MB 上限 / readFile；远端 64MB 上限未被动过

import { readFileSync, mkdtempSync, rmSync, mkdirSync, openSync, writeSync, closeSync, statSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { createServer, request as httpRequest } from 'node:http'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = readFileSync(root + '/lib/index.js', 'utf8')
const pkg = JSON.parse(readFileSync(root + '/package.json', 'utf8'))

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

let pass = 0, fail = 0
const check = (cond, label) => { if (cond) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ FAIL: ' + label) } }

// ---------------------------------------------------------------------------
// A. 纯函数 byteRangeOf
// ---------------------------------------------------------------------------
{
  console.log('A. byteRangeOf 真值表')
  const byteRangeOf = new Function(grab(src, 'function byteRangeOf') + '\nreturn byteRangeOf;')()
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  check(byteRangeOf(undefined, 100) === undefined && byteRangeOf('', 100) === undefined, 'A1 无 Range 头 → undefined（整文件 200）')
  check(eq(byteRangeOf('bytes=0-99', 100), { start: 0, end: 99 }), 'A2 bytes=0-99 → 0..99（整个文件也回 206）')
  check(eq(byteRangeOf('bytes=10-', 100), { start: 10, end: 99 }), 'A3 bytes=10- → 到文件末尾')
  check(eq(byteRangeOf('bytes=-10', 100), { start: 90, end: 99 }), 'A4 bytes=-10 → 最后 10 字节')
  check(eq(byteRangeOf('bytes=-1000', 100), { start: 0, end: 99 }), 'A5 后缀长度超过文件大小 → 整个文件')
  check(eq(byteRangeOf('bytes=0-1000', 100), { start: 0, end: 99 }), 'A6 上界超过文件末尾 → 截到 size-1')
  check(eq(byteRangeOf('bytes=42-42', 100), { start: 42, end: 42 }), 'A7 单字节区间')
  check(byteRangeOf('bytes=100-', 100) === 'unsatisfiable', 'A8 start 等于 size → 416')
  check(byteRangeOf('bytes=200-300', 100) === 'unsatisfiable', 'A9 start 超出 size → 416')
  check(byteRangeOf('bytes=-0', 100) === 'unsatisfiable', 'A10 bytes=-0 → 416')
  check(byteRangeOf('bytes=0-', 0) === 'unsatisfiable' && byteRangeOf('bytes=-5', 0) === 'unsatisfiable', 'A11 空文件带任何 Range → 416')
  check(byteRangeOf('bytes=0-9', 0) === 'unsatisfiable', 'A12 空文件 bytes=0-9 → 416')
  check(byteRangeOf('bytes=50-10', 100) === undefined, 'A13 start>end → 忽略（整文件 200）')
  check(byteRangeOf('bytes=0-9, 20-29', 100) === undefined, 'A14 多段 Range → 忽略（整文件 200）')
  check(byteRangeOf('items=0-9', 100) === undefined && byteRangeOf('bytes=abc', 100) === undefined && byteRangeOf('bytes=-', 100) === undefined, 'A15 畸形 Range → 忽略（整文件 200）')
  check(eq(byteRangeOf('  bytes=5-9  ', 100), { start: 5, end: 9 }), 'A16 头两端空白被忽略')
  check(byteRangeOf('bytes=99999999999999999999-', 100) === undefined, 'A17 非安全整数 → 忽略（不抛异常）')
}

// ---------------------------------------------------------------------------
// 沙箱：真实 handleSidebarFile + 真实流 helper；readFile 被换成"一调用就炸"
// ---------------------------------------------------------------------------
function makeHandler(rec) {
  const ctx = {
    logger: { debug() {}, warn() {}, error() {} },
    get(name) { if (name === 'sessions') return rec.sessions; return null }
  }
  const fn = new Function(
    'join', 'ctx', 'requestTrust', 'trustErrorMessage', 'writeJson', 'matchRemoteWorkspace', 'readRemoteInfoSync',
    'getProfile', 'localToRemote', 'remoteFetchBytes', 'REMOTE_DOWNLOAD_LIMIT', 'mediaTypeForPath',
    'sessionCwdFrom', 'resolveSessionPath', 'unresolvedPathMessage', 'stat', 'readFile', 'Buffer',
    'createReadStream', 'once', 'pipeline', 'byteRangeOf', 'streamLocalFileToResponse',
    grab(src, 'const MEDIA_TYPES =') + '\n' + grab(src, 'function mediaTypeForPath') + '\n' +
    grab(src, 'function byteRangeOf') + '\n' + grab(src, 'async function streamLocalFileToResponse') + '\n' +
    grab(src, 'function isAbsoluteLocalPath') + '\n' + grab(src, 'function classifyRequestPathSyntax') + '\n' +
    grab(src, 'function looksLikeRemoteAbsolutePath') + '\n' + grab(src, 'function resolveSessionPath') + '\n' +
    grab(src, 'function unresolvedPathMessage') + '\n' + grab(src, 'function sessionCwdFrom') + '\n' +
    grab(src, 'async function handleSidebarFile') + '\nreturn handleSidebarFile;'
  )(
    join, ctx, () => 'ok', () => 'denied',
    (res, status, body) => { res.status = status; res.body = JSON.stringify(body) },
    () => null, () => null, () => null, (p) => p,
    async () => { rec.remoteFetched++; throw new Error('remoteFetchBytes must not be called for a local path') },
    64 * 1024 * 1024,
    undefined, undefined, undefined, undefined,
    stat,
    async () => { rec.readFileCalls++; throw new Error('readFile must not be called: /sidebar/file should stream') },
    Buffer,
    createReadStream, once, pipeline, undefined, undefined
  )
  return fn
}

// ---------------------------------------------------------------------------
// 真实 HTTP 测试环境
// ---------------------------------------------------------------------------
const dir = mkdtempSync(join(tmpdir(), 'remote-ssh-stream-'))
const FILE_SIZE = 42_581_130 // 与报告里的 90 秒样片同尺寸（≈40.6MB，远超旧的 20MB 上限）
const BIG = join(dir, '测试样片-90秒.mp4')
const SMALL_TEXT = 'hello stream ✓\n'
const SMALL_HTML = '<!doctype html><script>document.title="ok"</script><h1>hi</h1>'
const SMALL_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>'
const SMALL_BIN = Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
const EMPTY = ''

function writeBigFile(path, size) {
  const CHUNK = 1024 * 1024
  const fd = openSync(path, 'w')
  try {
    const block = Buffer.allocUnsafe(CHUNK)
    for (let j = 0; j < CHUNK; j++) block[j] = (j * 31 + 7) & 0xff
    // 每个 1MiB 块先用同一个确定性图样写满，最后一块再按长度截断；校验时按同样规则重算。
    let left = size
    while (left > 0) {
      const n = Math.min(CHUNK, left)
      writeSync(fd, block, 0, n)
      left -= n
    }
  } finally {
    closeSync(fd)
  }
  return (() => {
    const h = createHash('sha256')
    const CH = 1024 * 1024
    const block = Buffer.allocUnsafe(CH)
    for (let j = 0; j < CH; j++) block[j] = (j * 31 + 7) & 0xff
    let left = size
    while (left > 0) { const n = Math.min(CH, left); h.update(block.subarray(0, n)); left -= n }
    return h.digest('hex')
  })()
}

function expectedSlice(size, start, end) {
  // 生成 [start, end] 的期望字节（仅用于小范围 Range 断言）
  const out = Buffer.allocUnsafe(end - start + 1)
  for (let i = start; i <= end; i++) {
    const inBlock = i % (1024 * 1024)
    out[i - start] = (inBlock * 31 + 7) & 0xff
  }
  return out
}

let bigSha = ''
try {
  bigSha = writeBigFile(BIG, FILE_SIZE)
  writeFileSafe(join(dir, 'note.txt'), SMALL_TEXT)
  writeFileSafe(join(dir, 'page.html'), SMALL_HTML)
  writeFileSafe(join(dir, 'icon.svg'), SMALL_SVG)
  writeFileSafe(join(dir, 'blob.bin'), SMALL_BIN)
  writeFileSafe(join(dir, 'empty.mp4'), EMPTY)
  mkdirSync(join(dir, 'subdir'))
} catch (e) {
  console.error('准备测试文件失败:', e)
  process.exit(1)
}
function writeFileSafe(p, data) {
  const fd = openSync(p, 'w')
  try { writeSync(fd, data) } finally { closeSync(fd) }
}

const rec = { readFileCalls: 0, remoteFetched: 0 }
const handler = makeHandler(rec)
const server = createServer((req, res) => {
  handler(req, res).catch((e) => {
    if (!res.headersSent) { res.writeHead(500, { 'content-type': 'text/plain' }); }
    res.end(String(e))
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const base = `http://127.0.0.1:${port}`

function fileUrl(rel, extra = '') {
  return `/sidebar/file?sessionId=s1&cwd=${encodeURIComponent(dir)}&path=${encodeURIComponent(rel)}${extra}`
}

function fetchBuf(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method: 'GET', headers }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end()
  })
}

try {
  // -------------------------------------------------------------------------
  // B. 旧实现必挂的场景：42.58MB 的本地 MP4
  // -------------------------------------------------------------------------
  {
    console.log('B. >20MB 本地文件：整文件流式下发')
    const r = await fetchBuf(fileUrl('测试样片-90秒.mp4'))
    check(r.status === 200, 'B1 42,581,130 字节 MP4 → 200（旧实现 400 "not a file or too large"）')
    check(r.body.length === FILE_SIZE, 'B2 收到全部字节（content-length=' + r.headers['content-length'] + '，实收 ' + r.body.length + '）')
    check(r.headers['content-length'] === String(FILE_SIZE), 'B3 content-length 等于文件大小')
    check(createHash('sha256').update(r.body).digest('hex') === bigSha, 'B4 整文件 SHA-256 与磁盘文件一致（无截断/无重复块）')
    check(r.headers['content-type'] === 'video/mp4', 'B5 content-type=video/mp4（<video> 能选对解复用器）')
    check(r.headers['accept-ranges'] === 'bytes', 'B6 声明 accept-ranges: bytes')
    check(r.headers['cache-control'] === 'no-cache', 'B7 cache-control: no-cache')
    check(r.headers['x-content-type-options'] === 'nosniff' && r.headers['referrer-policy'] === 'no-referrer', 'B8 带 nosniff / no-referrer')
    check(r.headers['content-security-policy'] === undefined, 'B9 非文档类（MP4）不加 CSP（否则影响内联播放）')
    check(r.headers['content-disposition'] === undefined, 'B10 非下载请求不带 attachment')
    check(r.headers['content-encoding'] === undefined || r.headers['content-encoding'] === 'identity', 'B11 未压缩（content-length 即实际字节数）')
    check(rec.readFileCalls === 0 && rec.remoteFetched === 0, 'B12 全程未调用 readFile、未走远端取回（纯本地流）')
  }

  {
    console.log('C. Range 请求（206 Partial Content）')
    const r0 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=0-99' })
    check(r0.status === 206, 'C1 bytes=0-99 → 206')
    check(r0.headers['content-range'] === `bytes 0-99/${FILE_SIZE}`, 'C2 content-range=bytes 0-99/' + FILE_SIZE + '（实为 ' + r0.headers['content-range'] + '）')
    check(r0.headers['content-length'] === '100' && r0.body.length === 100, 'C3 content-length=100 且实收 100 字节')
    check(r0.body.equals(expectedSlice(FILE_SIZE, 0, 99)), 'C4 首段 100 字节内容正确')
    check(r0.headers['accept-ranges'] === 'bytes' && r0.headers['content-type'] === 'video/mp4', 'C5 206 仍带 accept-ranges 与正确 content-type')

    const m = 21_474_836 // 越过旧的 20MB 边界取中段
    const r1 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: `bytes=${m}-${m + 4095}` })
    check(r1.status === 206 && r1.body.length === 4096, 'C6 越过 20MB 边界的中段 Range → 206 / 4096 字节')
    check(r1.headers['content-range'] === `bytes ${m}-${m + 4095}/${FILE_SIZE}`, 'C7 中段 content-range 正确')
    check(r1.body.equals(expectedSlice(FILE_SIZE, m, m + 4095)), 'C8 中段字节内容正确')

    const r2 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=-1000' })
    check(r2.status === 206 && r2.headers['content-range'] === `bytes ${FILE_SIZE - 1000}-${FILE_SIZE - 1}/${FILE_SIZE}`, 'C9 后缀 Range bytes=-1000 → 最后 1000 字节')
    check(r2.body.equals(expectedSlice(FILE_SIZE, FILE_SIZE - 1000, FILE_SIZE - 1)), 'C10 后缀区间字节内容正确')

    const r3 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: `bytes=${FILE_SIZE - 10}-` })
    check(r3.status === 206 && r3.headers['content-range'] === `bytes ${FILE_SIZE - 10}-${FILE_SIZE - 1}/${FILE_SIZE}` && r3.body.length === 10, 'C11 开区间 bytes=size-10- → 读到文件尾')
    check(r3.body.equals(expectedSlice(FILE_SIZE, FILE_SIZE - 10, FILE_SIZE - 1)), 'C12 开区间字节内容正确')

    const r4 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: `bytes=0-${FILE_SIZE + 500}` })
    check(r4.status === 206 && r4.headers['content-range'] === `bytes 0-${FILE_SIZE - 1}/${FILE_SIZE}` && r4.body.length === FILE_SIZE, 'C13 上界超出 → 截到 size-1 并返回完整内容')

    const r5 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=42-42' })
    check(r5.status === 206 && r5.body.length === 1 && r5.body[0] === expectedSlice(FILE_SIZE, 42, 42)[0], 'C14 单字节区间 bytes=42-42 → 1 字节')

    const r6 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: `bytes=${FILE_SIZE}-` })
    check(r6.status === 416 && r6.headers['content-range'] === `bytes */${FILE_SIZE}` && r6.body.length === 0, 'C15 start=size → 416 + content-range bytes */size，空正文')

    const r7 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=999999999999-' })
    check(r7.status === 416 && r7.headers['content-range'] === `bytes */${FILE_SIZE}`, 'C16 start 远超 size → 416（不崩溃）')

    const r8 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=0-9, 20-29' })
    check(r8.status === 200 && r8.body.length === FILE_SIZE && createHash('sha256').update(r8.body).digest('hex') === bigSha, 'C17 多段 Range → 按整文件 200 返回，内容完整')

    const r9 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=abc' })
    check(r9.status === 200 && r9.body.length === FILE_SIZE, 'C18 畸形 Range → 按整文件 200 返回')

    const r10 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=500-100' })
    check(r10.status === 200 && r10.body.length === FILE_SIZE, 'C19 start>end 的不可满足语法 → 忽略，整文件 200')

    const r11 = await fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=-0' })
    check(r11.status === 416 && r11.headers['content-range'] === `bytes */${FILE_SIZE}`, 'C20 bytes=-0 → 416')
  }

  {
    console.log('D. 小文件 / 响应头 / 错误分支')
    const t = await fetchBuf(fileUrl('note.txt'))
    check(t.status === 200 && t.headers['content-type'] === 'application/octet-stream' && t.body.toString('utf8') === SMALL_TEXT, 'D1 未知文本扩展名 → octet-stream 且内容正确（nosniff 下浏览器不猜类型）')
    check(t.headers['accept-ranges'] === 'bytes' && t.headers['content-length'] === String(Buffer.byteLength(SMALL_TEXT)), 'D2 小文件同样声明 accept-ranges 与准确 content-length')

    const h = await fetchBuf(fileUrl('page.html'))
    check(h.status === 200 && h.headers['content-type'] === 'text/html; charset=utf-8', 'D3 .html → text/html; charset=utf-8')
    check(h.headers['content-security-policy'] === "sandbox allow-scripts allow-popups allow-downloads allow-modals; object-src 'none'", 'D4 .html 带与 better-sidebar 一致的沙箱 CSP')
    check(h.body.toString('utf8') === SMALL_HTML, 'D5 html 正文流式输出正确')

    const s = await fetchBuf(fileUrl('icon.svg'))
    check(s.status === 200 && s.headers['content-type'] === 'image/svg+xml', 'D6 .svg → image/svg+xml')
    check(s.headers['content-security-policy'] === "sandbox; object-src 'none'", 'D7 .svg 带严格沙箱 CSP（不允许脚本）')
    check(s.body.toString('utf8') === SMALL_SVG, 'D8 svg 正文正确')

    const b = await fetchBuf(fileUrl('blob.bin'))
    check(b.status === 200 && Buffer.compare(b.body, SMALL_BIN) === 0 && b.headers['x-content-type-options'] === 'nosniff', 'D9 二进制未知类型逐字节一致')

    const dl = await fetchBuf(fileUrl('测试样片-90秒.mp4', '&download=1'), { Range: 'bytes=0-15' })
    check(dl.status === 206 && dl.headers['content-length'] === '16' && dl.headers['accept-ranges'] === 'bytes', 'D10 下载 + Range → 206/16 字节（续传语义）')
    check(dl.headers['content-disposition'] === `attachment; filename*=UTF-8''${encodeURIComponent('测试样片-90秒.mp4')}`, 'D11 download=1 → attachment; filename*=UTF-8\'\'…（中文名 UTF-8 编码正确）')

    const dirRes = await fetchBuf(fileUrl('subdir'))
    check(dirRes.status === 400 && dirRes.body.toString('utf8') === 'not a file', 'D12 目录 → 400 "not a file"（不再出现 "or too large"）')

    const missing = await fetchBuf(fileUrl('nope-不存在.mp4'))
    check(missing.status === 400 && /^cannot read:/.test(missing.body.toString('utf8')), 'D13 文件不存在 → 400 可读错误（流打开失败仍能回到外层 catch）')

    const empty = await fetchBuf(fileUrl('empty.mp4'))
    check(empty.status === 200 && empty.headers['content-length'] === '0' && empty.body.length === 0, 'D14 空文件整文件请求 → 200 / 0 字节')

    const emptyRange = await fetchBuf(fileUrl('empty.mp4'), { Range: 'bytes=0-' })
    check(emptyRange.status === 416 && emptyRange.headers['content-range'] === 'bytes */0', 'D15 空文件带 Range → 416 bytes */0')

    const bad = await fetchBuf('/sidebar/file?sessionId=s1&path=' + encodeURIComponent('note.txt'))
    check(bad.status === 400, 'D16 既无可用会话 cwd 又是相对路径 → 400（原有安全行为未变）')

    const wrongMethod = await new Promise((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port, path: fileUrl('note.txt'), method: 'POST' }, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }))
      })
      req.on('error', reject)
      req.end()
    })
    check(wrongMethod.status === 405, 'D17 非 GET → 405（原有行为未变）')
  }

  {
    console.log('E. 并发 / 客户端中途断开')
    const [a, b] = await Promise.all([
      fetchBuf(fileUrl('测试样片-90秒.mp4')),
      fetchBuf(fileUrl('测试样片-90秒.mp4'), { Range: 'bytes=1000-9999' })
    ])
    check(a.status === 200 && a.body.length === FILE_SIZE && createHash('sha256').update(a.body).digest('hex') === bigSha, 'E1 并发整文件下载完整')
    check(b.status === 206 && b.body.equals(expectedSlice(FILE_SIZE, 1000, 9999)), 'E2 并发 Range 下载内容正确')

    // 发起整文件下载，收到第一块数据后立即断开连接（模拟浏览器取消/关页面）
    await new Promise((resolve) => {
      const req = httpRequest({ host: '127.0.0.1', port, path: fileUrl('测试样片-90秒.mp4'), method: 'GET' }, (res) => {
        res.once('data', () => { req.destroy(); resolve() })
        res.on('error', () => resolve())
      })
      req.on('error', () => resolve())
      req.end()
    })
    // 给服务器一点时间处理 pipeline 的 premature close / destroy
    await new Promise((r) => setTimeout(r, 150))
    const after = await fetchBuf(fileUrl('note.txt'))
    check(after.status === 200 && after.body.toString('utf8') === SMALL_TEXT, 'E3 客户端中途断开后服务器仍能正常响应后续请求（无未处理异常/无资源泄漏报错）')
    check(process.listenerCount('uncaughtException') === 0 && rec.readFileCalls === 0, 'E4 断开期间未触发未捕获异常路径，且仍未调用 readFile')
  }

  {
    console.log('F. 接线断言')
    const handlerSrc = grab(src, 'async function handleSidebarFile')
    check(!/>\s*20 \* 1024 \* 1024/.test(handlerSrc) && !/too large/.test(handlerSrc), 'F1 本地分支不再有 20MB 大小上限 / "too large" 文案')
    check(!/readFile\(filePath\)/.test(handlerSrc), 'F2 本地分支不再整块 readFile(filePath)')
    check(/streamLocalFileToResponse\(filePath, info\.size, res, headers/.test(handlerSrc), 'F3 本地分支走流式下发 helper')
    check(/byteRangeOf\(typeof rangeHeader === "string"/.test(handlerSrc), 'F4 本地分支解析 Range 头')
    check(/const REMOTE_DOWNLOAD_LIMIT = 64 \* 1024 \* 1024;/.test(src) && /remoteFetchBytes\(profile, remotePath, REMOTE_DOWNLOAD_LIMIT\)/.test(src), 'F5 远端 64MB 上限与取回方式未改动（本次只修本地分支）')
    const media = new Function(grab(src, 'const MEDIA_TYPES =') + '\n' + grab(src, 'function mediaTypeForPath') + '\nreturn mediaTypeForPath;')()
    check(media('a.MP4') === 'video/mp4' && media('a.webm') === 'video/webm' && media('a.mp3') === 'audio/mpeg' && media('a.flac') === 'audio/flac', 'F6 媒体容器扩展名映射到 video/*、audio/*（大小写不敏感）')
    check(media('a.html') === 'text/html; charset=utf-8' && media('a.unknown') === 'application/octet-stream', 'F7 原有 html / 未知类型映射未变')
    check(/function streamLocalFileToResponse[\s\S]*?await once\(stream, "open"\)[\s\S]*?await pipeline\(stream, res\)/.test(grab(src, 'async function streamLocalFileToResponse')), 'F8 helper 先等 open 再提交响应头，再用 pipeline 背压写出')
    // 2.5.0 起版本线从 2.4.x 走到 2.5.x：按 semver 比较下限（不低于 2.4.27）
    const vp = String(pkg.version).split('.').map(Number)
    check(vp[0] > 2 || (vp[0] === 2 && (vp[1] > 4 || (vp[1] === 4 && vp[2] >= 27))), 'F9 package.json 版本不低于 2.4.27（' + pkg.version + '；发版由维护者决定，本次不代 bump）')
  }
} finally {
  await new Promise((r) => server.close(r))
  try { rmSync(dir, { recursive: true, force: true }) } catch (_) {}
}

console.log('')
console.log(`  结果: ${pass} 通过, ${fail} 失败`)
if (fail > 0) process.exitCode = 1
