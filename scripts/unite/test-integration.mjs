// Integration test harness: the real app against a disposable Postgres.
//
//   npm run test:integration
//
// Starts Postgres 16 in Docker (or uses DATABASE_URL when CI_POSTGRES=1, for GitHub's service container),
// applies the Prisma migrations, builds and starts the app with fictional test settings, runs every
// tests/integration/*.test.mjs file with Node's own test runner, writes .unite/test-results.json, and
// cleans up. Nothing here touches a real database, Stripe account, model provider or mailbox.
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { assertThrowawayDatabase, selectAreas } from './test-db-guard.mjs'

const isWin = process.platform === 'win32'
const npx = isWin ? 'npx.cmd' : 'npx'
const port = 3100 + Math.floor(Math.random() * 800)
const BASE = `http://localhost:${port}`
// A second server from the same build and database with SALES_OPEN=false, for the closed-sales tests.
const closedPort = port + 1000
const BASE_CLOSED = `http://localhost:${closedPort}`
const useServiceDb = process.env.CI_POSTGRES === '1'
const container = `colosseum-test-${randomBytes(3).toString('hex')}`
const pgPort = 55000 + Math.floor(Math.random() * 900)
const DATABASE_URL = useServiceDb ? process.env.DATABASE_URL : `postgresql://postgres:postgres@localhost:${pgPort}/colosseum_test`
// Refuse before anything starts: a non-throwaway database, or a TEST_ONLY that selects nothing real.
let selected
try {
  assertThrowawayDatabase(DATABASE_URL)
  selected = selectAreas(process.env.TEST_ONLY, readdirSync('tests/integration').filter(f => f.endsWith('.test.mjs')).map(f => f.replace('.test.mjs', '')).sort())
} catch (e) { console.error(`test:integration refused: ${e.message}`); process.exit(2) }
const WEBHOOK_SECRET = `whsec_test_${randomBytes(18).toString('hex')}`

// Fake Mailtrap (scripts/unite/fake-mailtrap.mjs, its own process): the app is pointed at it with MAILTRAP_API_BASE,
// so no real mail is ever sent. Started in step 2 below, once the app has been built.
const MAILTRAP_TOKEN = `fictional_${randomBytes(18).toString('hex')}`
const mailPort = 4000 + Math.floor(Math.random() * 900)
let mailServer = null

const testEnv = {
  ...process.env,
  NODE_ENV: 'production',
  DATABASE_URL,
  JWT_SECRET: randomBytes(36).toString('base64'),
  APP_URL: BASE,
  // Fictional Stripe test-mode values: the webhook only checks signatures locally, so no Stripe call is made.
  STRIPE_SECRET_KEY: `sk_test_fictional_${randomBytes(12).toString('hex')}`,
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  SALES_OPEN: 'true', // the main server tests the world after release; the closed server below tests the shipped default
  OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '',
  MAILTRAP_API_TOKEN: MAILTRAP_TOKEN, MAIL_FROM: 'Colosseum Test <no-reply@example.test>', MAILTRAP_API_BASE: `http://127.0.0.1:${mailPort}`,
  UPLOAD_MAX_MB: '1',
  LOG_LEVEL: 'warn',
  NEXT_TELEMETRY_DISABLED: '1',
}

let server = null
let closedServer = null
let containerId = null
function stopServer(s) {
  if (s && !s.killed) { try { isWin ? spawnSync('taskkill', ['/pid', String(s.pid), '/T', '/F']) : process.kill(-s.pid) } catch { /* already gone */ } }
}
function cleanup() {
  stopServer(server); stopServer(closedServer); stopServer(mailServer)
  // -v: `docker rm -f` keeps the container's unnamed volume, even with --rm, so every run left a database on disk (UNI-4232).
  // By id, never by name: the name could belong to a container this run did not create.
  if (containerId && spawnSync('docker', ['rm', '-f', '-v', containerId], { stdio: 'ignore' }).status !== 0) console.error(`could not remove test container ${containerId}; remove it with: docker rm -f -v ${containerId}`)
}
process.on('exit', cleanup)
// Without a handler these signals end Node before 'exit' runs, which would leave the container and its volume behind.
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(signal, () => process.exit(code))

function run(cmd, args, label) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: testEnv, shell: isWin })
  if (r.status !== 0) { console.error(`${label} failed (exit ${r.status})`); process.exit(1) }
}

async function waitFor(check, label, ms = 90_000) {
  const until = Date.now() + ms
  while (Date.now() < until) { if (await check().catch(() => false)) return; await sleep(500) }
  console.error(`timed out waiting for ${label}`); process.exit(1)
}

// 1. Database
if (!useServiceDb) {
  const started = spawnSync('docker', ['run', '-d', '--rm', '--name', container, '-e', 'POSTGRES_PASSWORD=postgres', '-e', 'POSTGRES_DB=colosseum_test', '-p', `${pgPort}:5432`, 'postgres:16-alpine'], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' })
  // Docker prints the id only for a container it created, even when that container then fails to start.
  containerId = /^[0-9a-f]{64}$/m.exec(started.stdout ?? '')?.[0] ?? null
  if (started.status !== 0 || !containerId) { console.error(`docker run failed (exit ${started.status})`); process.exit(1) }
  await waitFor(async () => spawnSync('docker', ['exec', containerId, 'pg_isready', '-U', 'postgres', '-d', 'colosseum_test']).status === 0, 'postgres')
  await sleep(1000)
}
run(npx, ['prisma', 'migrate', 'deploy'], 'prisma migrate deploy')

// 2. App
mailServer = spawn(process.execPath, ['scripts/unite/fake-mailtrap.mjs', String(mailPort)], { stdio: ['ignore', 'inherit', 'inherit'], detached: !isWin })
await waitFor(async () => (await fetch(`http://127.0.0.1:${mailPort}/__sent`)).ok, 'fake mailtrap')
if (process.env.SKIP_BUILD !== '1') run('npm', ['run', 'build'], 'build')
server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], { env: testEnv, stdio: ['ignore', 'inherit', 'inherit'], detached: !isWin })
closedServer = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(closedPort)], { env: { ...testEnv, APP_URL: BASE_CLOSED, SALES_OPEN: 'false' }, stdio: ['ignore', 'inherit', 'inherit'], detached: !isWin })
await waitFor(async () => (await fetch(`${BASE}/api/health`)).ok, 'app health')
await waitFor(async () => (await fetch(`${BASE_CLOSED}/api/health`)).ok, 'closed app health')

// 3. Tests, one area per file
// TEST_ONLY=auth,exports runs a subset (used for mutation checks); unset runs everything. Checked at start-up.
const files = selected.map(a => `${a}.test.mjs`)
const areas = {}
let failedFiles = 0
for (const f of files) {
  const area = f.replace('.test.mjs', '')
  const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', `tests/integration/${f}`], {
    env: { ...testEnv, TEST_BASE_URL: BASE, TEST_BASE_URL_CLOSED: BASE_CLOSED, TEST_DATABASE_URL: DATABASE_URL, TEST_WEBHOOK_SECRET: WEBHOOK_SECRET, TEST_MAIL_URL: `http://127.0.0.1:${mailPort}`, TEST_MAILTRAP_TOKEN: MAILTRAP_TOKEN }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  })
  process.stdout.write(r.stdout); process.stderr.write(r.stderr)
  const num = k => Number(new RegExp(`^# ${k} (\\d+)`, 'm').exec(r.stdout)?.[1] ?? 0)
  const todos = [...r.stdout.matchAll(/^\s*(?:not )?ok \d+ - (.*?) # TODO(.*)$/gm)].map(m => `${m[1].trim()} | ${m[2].trim()}`)
  areas[area] = { pass: num('pass') - todos.length, fail: num('fail'), skip: num('skipped'), todo: num('todo'), todos, exit: r.status }
  if (r.status !== 0) failedFiles++
}
const headSha = (() => { try { return execFileSync('git', ['rev-parse', 'HEAD']).toString().trim() } catch { return null } })()
mkdirSync('.unite', { recursive: true })
writeFileSync('.unite/test-results.json', JSON.stringify({ headSha, ranAt: new Date().toISOString(), node: process.version, areas }, null, 2) + '\n')
console.log('\nSummary:', JSON.stringify(Object.fromEntries(Object.entries(areas).map(([a, s]) => [a, `${s.pass} pass, ${s.fail} fail, ${s.skip} skip, ${s.todo} todo`])), null, 1))
process.exit(failedFiles ? 1 : 0)
