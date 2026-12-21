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
const FAKE_DOCKER = `#!/bin/sh
echo "$*" >> "$FAKE_STATE/log"
case "$1" in
  run) while [ $# -gt 0 ]; do [ "$1" = --name ] && echo "$2" > "$FAKE_STATE/container"; shift; done; : > "$FAKE_STATE/volume" ;;
  exec) exit "$FAKE_PG_READY" ;;
  rm)
    shift; volumes=no; name=
    for a in "$@"; do case "$a" in -v|--volumes|-fv|-vf) volumes=yes ;; -*) ;; *) name="$a" ;; esac; done
    [ "$name" = "$(cat "$FAKE_STATE/container")" ] || exit 1
    rm "$FAKE_STATE/container"; [ $volumes = no ] || rm "$FAKE_STATE/volume" ;;
  *) exit 64 ;;
esac
`
function fakeDocker(t, pgReady) {
  const dir = mkdtempSync(join(tmpdir(), 'colosseum-harness-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const [name, body] of [['docker', FAKE_DOCKER], ['npx', '#!/bin/sh\necho "planted migration failure" >&2\nexit 1\n']]) {
    writeFileSync(join(dir, name), body); chmodSync(join(dir, name), 0o755)
  }
  return { dir, env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, FAKE_STATE: dir, FAKE_PG_READY: String(pgReady), CI_POSTGRES: '', TEST_ONLY: '' } }
}
function assertNothingLeft(dir) {
  const log = readFileSync(join(dir, 'log'), 'utf8')
  assert.equal(existsSync(join(dir, 'container')), false, `the test container was left behind:\n${log}`)
  assert.equal(existsSync(join(dir, 'volume')), false, `the test database volume was left behind:\n${log}`)
  // Its own container only: exactly one removal, by name, and no other clean-up command.
  const name = /--name (colosseum-test-[0-9a-f]{6}) /.exec(log)?.[1]
  const others = log.trim().split('\n').filter(l => !/^(run|exec) /.test(l))
  assert.equal(others.length, 1, log)
  assert.ok(name && others[0].startsWith('rm ') && others[0].endsWith(` ${name}`), log)
}
const posixOnly = { skip: process.platform === 'win32' && 'the stand-in docker is a shell script', timeout: 60_000 }
test('a run that fails part way removes its own container and volume', posixOnly, t => {
  const { dir, env } = fakeDocker(t, 0)
  const r = spawnSync(process.execPath, ['scripts/unite/test-integration.mjs'], { env, encoding: 'utf8', timeout: 30_000 })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /prisma migrate deploy failed/)
  assertNothingLeft(dir)
})
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`a run stopped by ${signal} removes its own container and volume`, posixOnly, async t => {
    const { dir, env } = fakeDocker(t, 1) // the database never becomes ready, so the run is still waiting when stopped
    const child = spawn(process.execPath, ['scripts/unite/test-integration.mjs'], { env, stdio: 'ignore' })
    t.after(() => child.kill('SIGKILL'))
    const exited = new Promise(resolve => child.on('exit', c => resolve(c)))
    const waiting = () => existsSync(join(dir, 'log')) && /^exec /m.test(readFileSync(join(dir, 'log'), 'utf8'))
    for (let i = 0; i < 200 && !waiting(); i++) await sleep(50)
    assert.ok(waiting(), 'the run never reached the database wait')
    child.kill(signal)
    assert.equal(await exited, code)
    assertNothingLeft(dir)
  })
}
