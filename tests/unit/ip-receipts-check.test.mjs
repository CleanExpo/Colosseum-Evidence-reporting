// Tests for the run-receipt check (UNI-4120). Each test plants one bad case. All data is fictional.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../../scripts/check-ip-receipts.mjs', import.meta.url))
const sha = s => createHash('sha256').update(s).digest('hex')

function good() {
  const item = {
    id: 'made-up', topic: 't', kind: 'finding', statement: 'Fictional: a made-up wall dried in four days.',
    source: { type: 'doi', id: '10.5555/fx-1', url: 'https://doi.org/10.5555/fx-1', title: 'Fictional paper', year: 2024, access: 'open' },
    verified_by: [{ family: 'claude', model: 'fx-c', at: '2026-12-01' }, { family: 'gpt', model: 'fx-g', at: '2026-12-01' }]
  }
  const run = (family, model) => {
    const answer = JSON.stringify({ items: [{ id: 'made-up', supported: true, copied: false }] })
    return { family, model_reported_by_cli: model, started_at: '2026-12-01T01:02:03+00:00', exit: 0, input_sha256: sha('in'), output_sha256: sha(answer), raw_output_sha256: sha('raw'), answer }
  }
  const receipt = {
    item: item.id, source: { ...item.source }, source_file: { what: 'fictional.pdf', sha256: sha('pdf') },
    checked_sha256: sha(JSON.stringify({ id: item.id, kind: item.kind, statement: item.statement, quantitative: null })),
    checks: [run('claude', 'fx-c'), run('gpt', 'fx-g')]
  }
  return { item, receipt }
}

function runOn(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ip-receipts-'))
  try {
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true })
      writeFileSync(join(dir, rel), JSON.stringify(body))
    }
    const r = spawnSync(process.execPath, [SCRIPT, '--root', dir], { encoding: 'utf8' })
    return { code: r.status, out: `${r.stdout}\n${r.stderr}` }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const store = ({ item, receipt }) => ({ 'ip-evidence/t/made-up.json': item, 'ip-evidence-receipts/t/made-up.json': receipt })

function expectFail(files, reason) {
  const { code, out } = runOn(files)
  assert.equal(code, 1, out)
  assert.match(out, reason)
}
// Changes a run's answer and keeps its hash right, so only the verdict is wrong.
const answerWith = (g, verdict) => {
  const answer = JSON.stringify({ items: verdict ? [{ id: 'made-up', ...verdict }] : [] })
  Object.assign(g.receipt.checks[1], { answer, output_sha256: sha(answer) })
  return store(g)
}

test('an item with a matching run for each model passes', () => {
  const { code, out } = runOn(store(good()))
  assert.equal(code, 0, out)
  assert.match(out, /1 item\(s\), 2 model run\(s\) matched/)
})
test('the committed store passes', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' })
  if (r.status === 2) assert.match(r.stderr, /no real items; nothing was checked/)
  else assert.equal(r.status, 0, r.stderr)
})
test('the preserved review store passes', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--root', fileURLToPath(new URL('../../source-lawfulness/review/', import.meta.url))], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
})
test('an item with no receipt fails', () => expectFail({ 'ip-evidence/t/made-up.json': good().item }, /no receipt/))
test('a statement edited after the check fails', () => {
  const g = good(); g.item.statement = 'Fictional: a made-up wall dried in two days.'
  expectFail(store(g), /not the text that was checked/)
})
for (const [field, value] of [['id', '10.5555/fx-2'], ['url', 'https://doi.org/10.5555/fx-2'], ['title', 'Another paper'], ['year', 1953]]) {
  test(`a source ${field} edited after the check fails`, () => {
    const g = good(); g.item.source[field] = value
    expectFail(store(g), /the source is not the one that was checked/)
  })
}
test('a receipt with no source fails', () => {
  const g = good(); delete g.receipt.source
  expectFail(store(g), /the source is not the one that was checked/)
})
test('a receipt for another item fails', () => {
  const g = good(); g.receipt.item = 'other'
  expectFail(store(g), /the receipt is for item "other"/)
})
test('a receipt with no document hash fails', () => {
  const g = good(); delete g.receipt.source_file
  expectFail(store(g), /no sha256 of the document/)
})
test('a quantitative field added after the check fails', () => {
  const g = good(); g.item.quantitative = { units: 'days' }
  expectFail(store(g), /not the text that was checked/)
})
test('a model named with no run fails', () => {
  const g = good(); g.receipt.checks.pop()
  expectFail(store(g), /names gpt fx-g on 2026-12-01, but no run matches/)
})
test('a model id that differs from the run fails', () => {
  const g = good(); g.item.verified_by[1].model = 'fx-other'
  expectFail(store(g), /names gpt fx-other/)
})
test('a date that differs from the run fails', () => {
  const g = good(); g.item.verified_by[1].at = '2026-12-02'
  expectFail(store(g), /on 2026-12-02, but no run matches/)
})
test('an answer that does not match its hash fails', () => {
  const g = good(); g.receipt.checks[1].answer += ' '
  expectFail(store(g), /does not match output_sha256/)
})
test('a run that rejected the item fails', () => expectFail(answerWith(good(), { supported: false, copied: false }), /does not support the item/))
test('a run that found copied wording fails', () => expectFail(answerWith(good(), { supported: true, copied: true }), /does not support the item/))
test('a run whose answer leaves the item out fails', () => expectFail(answerWith(good(), null), /does not support the item/))
test('a run that exited with an error fails', () => {
  const g = good(); g.receipt.checks[0].exit = 1
  expectFail(store(g), /exit 1/)
})
test('a run with no input hash fails', () => {
  const g = good(); delete g.receipt.checks[0].input_sha256
  expectFail(store(g), /input_sha256 is not a sha256/)
})
test('a receipt with no item fails', () => expectFail({ ...store(good()), 'ip-evidence-receipts/t/other.json': {} }, /receipt has no item/))
test('a dropped item back in the store fails', () => expectFail({ ...store(good()), 'ip-evidence-receipts/dropped/made-up.json': {} }, /was dropped, but is in the store/))
test('a human reviewer needs no model run', () => {
  const g = good(); g.item.verified_by = [{ family: 'human', model: 'reviewer-1', at: '2026-12-01' }]
  assert.equal(runOn(store(g)).code, 0)
})
test('no real items is not a pass (exit 2)', () => assert.equal(runOn({ 'ip-evidence/schema.json': {} }).code, 2))
test('unknown arguments stop with exit 2', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--root=/nowhere'], { encoding: 'utf8' }).status, 2)
})
