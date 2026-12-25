// The integration harness must refuse a real database and an empty test selection before it starts anything.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { assertThrowawayDatabase, selectAreas } from '../../scripts/unite/test-db-guard.mjs'

test('accepts the CI service database', () => {
  assert.equal(assertThrowawayDatabase('postgresql://postgres:postgres@localhost:5432/colosseum_test'), 'colosseum_test')
})
test('refuses a remote host, a non-test name, and a malformed URL', () => {
  assert.throws(() => assertThrowawayDatabase('postgresql://u:p@db.example.com:5432/colosseum_test'), /non-local/)
  assert.throws(() => assertThrowawayDatabase('postgresql://u:p@localhost:5432/colosseum'), /_test/)
  assert.throws(() => assertThrowawayDatabase('postgresql://u:p@localhost:5432/postgres'), /_test/)
  assert.throws(() => assertThrowawayDatabase('not a url'), /valid URL/)
})
test('TEST_ONLY must name real areas and select at least one', () => {
  const all = ['auth', 'exports']
  assert.deepEqual(selectAreas('', all), all)
  assert.deepEqual(selectAreas('exports', all), ['exports'])
  assert.throws(() => selectAreas('typo', all), /unknown TEST_ONLY/)
  assert.throws(() => selectAreas('', []), /no test files/)
})
function harness(env) {
  return spawnSync(process.execPath, ['scripts/unite/test-integration.mjs'], { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 30_000 })
}
test('the harness stops before migrations when pointed at a non-test database', () => {
  const r = harness({ CI_POSTGRES: '1', DATABASE_URL: 'postgresql://u:p@db.example.com:5432/production', TEST_ONLY: '' })
  assert.equal(r.status, 2, r.stderr)
  assert.match(r.stderr, /refused: refusing a non-local database host/)
})
test('the harness stops when TEST_ONLY names no real area', () => {
  const r = harness({ CI_POSTGRES: '1', DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/colosseum_test', TEST_ONLY: 'typo' })
  assert.equal(r.status, 2, r.stderr)
  assert.match(r.stderr, /unknown TEST_ONLY/)
})

// UNI-4232: Docker keeps a container's unnamed volume after `docker rm -f`, even one started with --rm, unless -v is given.
// Every run left its test database on disk. The stand-in docker below follows that rule, so no Docker is needed here.
// GitHub's integration job uses a service database and never takes this path, so these tests are its only cover there.
const ID = 'c0'.repeat(32)
const FAKE_DOCKER = `#!/bin/sh
echo "$*" >> "$FAKE_STATE/log"
case "$1" in
  run)
    [ "$FAKE_RUN" = conflict ] && { echo "the container name is already in use" >&2; exit 125; }
    : > "$FAKE_STATE/container"; : > "$FAKE_STATE/volume"; echo ${ID}
    [ "$FAKE_RUN" = ok ] || exit 125 ;;
  exec) exit "$FAKE_PG_READY" ;;
  rm)
    [ "$FAKE_RM" = refused ] && { echo "refused" >&2; exit 1; }
    case "$*" in *" ${ID}") ;; *) exit 1 ;; esac
    rm "$FAKE_STATE/container"; case "$*" in *" -v "*) rm "$FAKE_STATE/volume" ;; esac ;;
  *) exit 64 ;;
esac
`
function fakeDocker(t, settings = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'colosseum-harness-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const [name, body] of [['docker', FAKE_DOCKER], ['npx', '#!/bin/sh\necho "planted migration failure" >&2\nexit 1\n']]) {
    writeFileSync(join(dir, name), body); chmodSync(join(dir, name), 0o755)
  }
  const env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, FAKE_STATE: dir, FAKE_RUN: 'ok', FAKE_RM: 'ok', FAKE_PG_READY: '0', CI_POSTGRES: '', TEST_ONLY: '', ...settings }
  return { dir, env, log: () => (existsSync(join(dir, 'log')) ? readFileSync(join(dir, 'log'), 'utf8').trim().split('\n') : []) }
}
// Everything the script asked docker to do, other than start the database and ask whether it is ready.
const removals = lines => lines.filter(l => !/^(run|exec) /.test(l))
function assertNothingLeft({ dir, log }) {
  assert.equal(existsSync(join(dir, 'container')), false, `the test container was left behind: ${log().at(-1)}`)
  assert.equal(existsSync(join(dir, 'volume')), false, `the test database volume was left behind: ${log().at(-1)}`)
  // Exactly one removal, naming only the container this run was given.
  assert.deepEqual(removals(log()), [`rm -f -v ${ID}`])
}
const run = env => spawnSync(process.execPath, ['scripts/unite/test-integration.mjs'], { env, encoding: 'utf8', timeout: 30_000 })
const posixOnly = { skip: process.platform === 'win32' && 'the stand-in docker is a shell script', timeout: 60_000 }
test('a run that fails part way removes its own container and volume', posixOnly, t => {
  const fake = fakeDocker(t)
  const r = run(fake.env)
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /prisma migrate deploy failed/)
  assertNothingLeft(fake)
})
test('a container that was created but could not start is removed with its volume', posixOnly, t => {
  const fake = fakeDocker(t, { FAKE_RUN: 'start-failed' })
  const r = run(fake.env)
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /docker run failed/)
  assertNothingLeft(fake)
})
test('when docker creates nothing (the name is taken) the run removes nothing', posixOnly, t => {
  const fake = fakeDocker(t, { FAKE_RUN: 'conflict' })
  const r = run(fake.env)
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /docker run failed/)
  assert.deepEqual(removals(fake.log()), [])
})
test('a removal that docker refuses is reported with the container id', posixOnly, t => {
  const r = run(fakeDocker(t, { FAKE_RM: 'refused' }).env)
  assert.equal(r.status, 1, r.stderr)
  assert.ok(r.stderr.includes(`could not remove test container ${ID}`), r.stderr)
})
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`a run stopped by ${signal} removes its own container and volume`, posixOnly, async t => {
    const fake = fakeDocker(t, { FAKE_PG_READY: '1' }) // never ready, so the run is still waiting when it is stopped
    const child = spawn(process.execPath, ['scripts/unite/test-integration.mjs'], { env: fake.env, stdio: 'ignore' })
    t.after(() => child.kill('SIGKILL'))
    const exited = new Promise(resolve => child.on('exit', c => resolve(c)))
    const waiting = () => fake.log().some(l => l.startsWith('exec '))
    for (let i = 0; i < 200 && !waiting(); i++) await sleep(50)
    assert.ok(waiting(), 'the run never reached the database wait')
    child.kill(signal)
    assert.equal(await exited, code)
    assertNothingLeft(fake)
  })
}
