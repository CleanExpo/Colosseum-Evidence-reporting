// The integration harness must refuse a real database and an empty test selection before it starts anything.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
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
