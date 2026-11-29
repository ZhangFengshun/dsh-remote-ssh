#!/usr/bin/env node
// 2026-11-18 | Gemini 4 Hydrogen: reusable concurrent read-only GitHub/npm/CI patrol script for dsh-remote-ssh cron checks.
/**
 * Read-only repository activity patrol for ZhangFengshun/dsh-remote-ssh.
 * Replaces per-run inline temp scripts in daily 09:00 / 12:00 / 21:00 checks.
 *
 * Usage:
 *   node scripts/check-repo-activity.mjs --hours 24
 *   node scripts/check-repo-activity.mjs --hours 6 --json
 *   node scripts/check-repo-activity.mjs --since 2026-11-18T00:00:00Z
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const execFileAsync = promisify(execFile)

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const REPO = 'ZhangFengshun/dsh-remote-ssh'
const PKG = '@zhangfengshun/dsh-remote-ssh'

function parseArgs(argv) {
  const opts = { hours: 24, since: null, json: false, includeMeta: true }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--hours' && argv[i + 1]) opts.hours = Number(argv[++i])
    else if (a === '--since' && argv[i + 1]) opts.since = argv[++i]
    else if (a === '--json') opts.json = true
    else if (a === '--no-meta') opts.includeMeta = false
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node scripts/check-repo-activity.mjs [--hours N] [--since ISO] [--json] [--no-meta]')
      process.exit(0)
    }
  }
  if (!Number.isFinite(opts.hours) || opts.hours <= 0) {
    console.error('Invalid --hours value')
    process.exit(2)
  }
  if (!opts.since) {
    opts.since = new Date(Date.now() - opts.hours * 3600 * 1000).toISOString()
  }
  return opts
}

// 2026-11-18 | Gemini 4 Hydrogen: run gh/npm CLI probes asynchronously so Promise.all executes them in parallel.
async function runCmdAsync(bin, args, timeoutMs = 20000) {
  const { stdout } = await execFileAsync(bin, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: timeoutMs,
  })
  return String(stdout || '').trim()
}

async function ghJsonAsync(args) {
  const out = await runCmdAsync('gh', args)
  return out ? JSON.parse(out) : []
}

async function safeAsync(fn, fallback) {
  try {
    return { ok: true, value: await fn() }
  } catch (err) {
    return { ok: false, value: fallback, error: String(err.message || err).split('\n')[0] }
  }
}

const opts = parseArgs(process.argv.slice(2))
const checkedAt = new Date().toISOString()

const metaRunsPromise = opts.includeMeta
  ? safeAsync(
      () => ghJsonAsync(['run', 'list', '--repo', REPO, '--limit', '3',
        '--json', 'databaseId,name,status,conclusion,createdAt,headBranch,headSha']),
      [],
    )
  : Promise.resolve({ ok: true, value: [] })

const metaNpmPromise = opts.includeMeta
  ? safeAsync(async () => {
      const cmd = process.platform === 'win32' ? 'cmd' : 'npm'
      const args = process.platform === 'win32'
        ? ['/c', 'npm', 'view', PKG, 'dist-tags.latest']
        : ['view', PKG, 'dist-tags.latest']
      return runCmdAsync(cmd, args, 15000)
    }, null)
  : Promise.resolve({ ok: true, value: null })

const [openIssuesRes, allIssuesRes, allPrsRes, notifRes, runsRes, npmRes] = await Promise.all([
  safeAsync(
    () => ghJsonAsync(['issue', 'list', '--repo', REPO, '--state', 'open', '--limit', '50',
      '--json', 'number,title,updatedAt,createdAt,author,comments']),
    [],
  ),
  safeAsync(
    () => ghJsonAsync(['issue', 'list', '--repo', REPO, '--state', 'all', '--limit', '100',
      '--json', 'number,title,state,updatedAt']),
    [],
  ),
  safeAsync(
    () => ghJsonAsync(['pr', 'list', '--repo', REPO, '--state', 'all', '--limit', '50',
      '--json', 'number,title,state,updatedAt,isDraft']),
    [],
  ),
  safeAsync(
    async () => (await ghJsonAsync(['api', 'notifications', '--paginate'])).filter(
      (n) => (n?.repository?.full_name || '').toLowerCase() === REPO.toLowerCase(),
    ),
    [],
  ),
  metaRunsPromise,
  metaNpmPromise,
])

const latestRuns = runsRes.ok ? runsRes.value : []
const npmLatest = npmRes.ok && npmRes.value ? npmRes.value : null
const warnings = [
  ...(!runsRes.ok ? [`runs: ${runsRes.error}`] : []),
  ...(!npmRes.ok ? [`npm: ${npmRes.error}`] : []),
]

const recentIssues = allIssuesRes.value.filter((i) => i.updatedAt >= opts.since)
const recentPrs = allPrsRes.value.filter((p) => p.updatedAt >= opts.since)
const openPrs = allPrsRes.value.filter((p) => String(p.state).toUpperCase() === 'OPEN')

let lastActivityAt = null
for (const item of [...allIssuesRes.value, ...allPrsRes.value]) {
  if (item.updatedAt && (!lastActivityAt || item.updatedAt > lastActivityAt)) {
    lastActivityAt = item.updatedAt
  }
}

const errors = [openIssuesRes, allIssuesRes, allPrsRes, notifRes]
  .filter((r) => !r.ok)
  .map((r) => r.error)

const hasUpdates = recentIssues.length > 0 || recentPrs.length > 0 || notifRes.value.length > 0

const payload = {
  repo: REPO,
  checkedAt,
  since: opts.since,
  hours: opts.hours,
  hasUpdates,
  lastActivityAt,
  counts: {
    openIssues: openIssuesRes.value.length,
    recentIssues: recentIssues.length,
    openPrs: openPrs.length,
    recentPrs: recentPrs.length,
    unreadNotifications: notifRes.value.length,
  },
  openIssues: openIssuesRes.value.map((i) => {
    const lastComment = (i.comments || []).at(-1)
    return {
      number: i.number,
      title: i.title,
      updatedAt: i.updatedAt,
      author: i.author?.login || null,
      commentsCount: (i.comments || []).length,
      lastCommentAt: lastComment?.createdAt || null,
      lastCommentAuthor: lastComment?.author?.login || null,
      lastCommentPreview: lastComment ? String(lastComment.body || '').replace(/\s+/g, ' ').slice(0, 140) : null,
    }
  }),
  recentIssues,
  openPrs,
  recentPrs,
  unreadNotifications: notifRes.value.map((n) => ({
    id: n.id,
    reason: n.reason,
    title: n.subject?.title,
    type: n.subject?.type,
    updatedAt: n.updated_at,
  })),
  npmLatest,
  latestRuns,
  warnings,
  errors,
}

if (opts.json) {
  console.log(JSON.stringify(payload, null, 2))
} else {
  console.log(`checkedAt=${checkedAt} | since=${opts.since} (${opts.hours}h) | hasUpdates=${hasUpdates}`)
  console.log(
    `openIssues=${payload.counts.openIssues} | recentIssues=${payload.counts.recentIssues} | ` +
    `openPrs=${payload.counts.openPrs} | recentPrs=${payload.counts.recentPrs} | ` +
    `unreadNotif=${payload.counts.unreadNotifications} | lastActivityAt=${lastActivityAt || 'none'}`
  )
  if (npmLatest || latestRuns.length) {
    const r0 = latestRuns[0]
    const sha = r0?.headSha ? `@${String(r0.headSha).slice(0, 7)}` : ''
    const ci = r0 ? `${r0.name}:${r0.conclusion || r0.status}${sha}` : 'n/a'
    console.log(`npmLatest=${npmLatest || 'n/a'} | latestCI=${ci}`)
  }
  for (const i of payload.openIssues) {
    console.log(`  open #${i.number} [updated=${i.updatedAt}] comments=${i.commentsCount} | ${i.title.slice(0, 80)}`)
    if (i.lastCommentPreview) {
      console.log(`    last comment (${i.lastCommentAt} by ${i.lastCommentAuthor}): ${i.lastCommentPreview}`)
    }
  }
  for (const i of recentIssues) {
    console.log(`  recentIssue #${i.number} [${i.state}] updated=${i.updatedAt} | ${i.title.slice(0, 80)}`)
  }
  for (const p of recentPrs) {
    console.log(`  recentPR #${p.number} [${p.state}] updated=${p.updatedAt} | ${p.title.slice(0, 80)}`)
  }
  if (warnings.length) {
    console.warn(`warnings: ${warnings.join('; ')}`)
  }
  if (errors.length) {
    console.error(`errors: ${errors.join('; ')}`)
  }
}
process.exit(errors.length ? 1 : 0)
