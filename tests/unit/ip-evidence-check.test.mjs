// Tests for the primary-source gate (UNI-4120). Each test plants one bad case in a throwaway store and
// proves scripts/check-ip-evidence.mjs exits non-zero and names the reason. All data is fictional.
//
// IP_EVIDENCE_SCRIPT points the tests at another copy of the script. scripts/unite/mutate-ip-evidence.mjs
// uses it to switch each rule off in turn and prove these tests then fail.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SCRIPT = process.env.IP_EVIDENCE_SCRIPT || join(ROOT, 'scripts', 'check-ip-evidence.mjs')

function goodItem(over = {}) {
  const base = {
    id: 'fx-good-item',
    topic: 'fx-topic',
    kind: 'finding',
    statement: 'Fictional fixture: an invented finding that a made-up wall dried in four days under made-up conditions.',
    source: {
      type: 'doi',
      id: '10.5555/fx-test-0001',
      url: 'https://doi.org/10.5555/fx-test-0001',
      title: 'Fictional test paper',
      year: 2024,
      access: 'open'
    },
    jurisdiction: 'AU+NZ',
    in_model_baseline: false,
    verified_by: [
      { family: 'claude', model: 'claude-opus-5-5', at: '2026-12-01' },
      { family: 'gpt', model: 'fixture-gpt-model', at: '2026-12-01' }
    ],
    verified_at: '2026-12-01'
  }
  return { ...base, ...over, source: { ...base.source, ...(over.source || {}) } }
}

// files: { 'relative/path': object-or-string }. Returns { code, out }.
function runOn(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ip-evidence-'))
  try {
    for (const [rel, body] of Object.entries(files)) {
      const p = join(dir, rel)
      mkdirSync(dirname(p), { recursive: true })
      writeFileSync(p, typeof body === 'string' ? body : JSON.stringify(body, null, 2))
    }
    const r = spawnSync(process.execPath, [SCRIPT, '--root', dir], { encoding: 'utf8' })
    return { code: r.status, out: `${r.stdout}\n${r.stderr}` }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const at = (item, folder = '_fixtures/fx-topic') => ({ [`${folder}/${item.id}.json`]: item })

function expectFail(files, reason) {
  const { code, out } = runOn(files)
  assert.equal(code, 1, `expected exit 1, got ${code}\n${out}`)
  assert.match(out, reason, `exit 1, but not for the planted reason\n${out}`)
}

// ---------- the good case ----------

test('a good fictional store passes and is counted', () => {
  const a = goodItem()
  const b = goodItem({ id: 'fx-second', in_model_baseline: true, statement: 'Fictional fixture: a second invented finding about made-up air movement in a made-up room.' })
  const { code, out } = runOn({ ...at(a), ...at(b), 'README.md': '# fictional store\n' })
  assert.equal(code, 0, out)
  assert.match(out, /2 item\(s\): 0 real, 2 fictional fixture/)
  assert.match(out, /_fixtures\/fx-topic\s+2\s+1/)
})

test('the committed store passes', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--root', join(ROOT, 'ip-evidence')], { encoding: 'utf8' })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
})

test('an empty store is not a pass (exit 2)', () => {
  const { code, out } = runOn({ 'README.md': '# empty\n' })
  assert.equal(code, 2, out)
  assert.match(out, /zero items/)
})

// ---------- source type ----------

test('missing source.type fails', () => {
  const item = goodItem()
  delete item.source.type
  expectFail(at(item), /source\.type is missing/)
})

for (const t of ['model', 'llm', 'memory', 'LLM']) {
  test(`source.type "${t}" fails as a lead, not evidence`, () => {
    expectFail(at(goodItem({ source: { type: t } })), /is an AI model or memory; that is a lead, not evidence/)
  })
}

// ---------- schema ----------

test('a required field missing fails', () => {
  const item = goodItem()
  delete item.kind
  expectFail(at(item), /kind: required field missing/)
})

test('a kind outside the list fails', () => {
  expectFail(at(goodItem({ kind: 'opinion' })), /kind: "opinion" is not one of/)
})

test('an extra field fails', () => {
  expectFail(at(goodItem({ notes: 'the model said so' })), /notes: field not allowed/)
})

test('a wrong type fails', () => {
  expectFail(at(goodItem({ source: { year: '2024' } })), /source\.year: expected integer, got string/)
})

test('a malformed date fails the schema pattern', () => {
  expectFail(at(goodItem({ verified_at: '19/12/2026' })), /verified_at: "19\/12\/2026" does not match/)
})

test('an impossible date fails', () => {
  expectFail(at(goodItem({ verified_at: '2026-02-30' })), /is not a real date/)
})

test('a future verification date fails', () => {
  expectFail(at(goodItem({ verified_at: '2099-01-01' })), /is in the future/)
})

// ---------- identifiers ----------

test('a badly formed DOI fails', () => {
  expectFail(at(goodItem({ source: { id: 'doi:10.55/x', url: 'https://doi.org/doi:10.55/x' } })), /not a well-formed DOI/)
})

test('a DOI url that does not resolve the DOI fails', () => {
  expectFail(at(goodItem({ source: { url: 'https://example.org/paper' } })), /source\.url must be https:\/\/doi\.org\//)
})

test('a PMID that is not digits fails', () => {
  expectFail(at(goodItem({ source: { type: 'pmid', id: 'PMC12345', url: 'https://pubmed.ncbi.nlm.nih.gov/PMC12345/' } })), /is not a PMID/)
})

test('a PMID with a url elsewhere fails', () => {
  expectFail(at(goodItem({ source: { type: 'pmid', id: '12345', url: 'https://example.org/12345' } })), /source\.url must be https:\/\/pubmed/)
})

test('a patent number without a kind code fails', () => {
  expectFail(at(goodItem({ source: { type: 'patent', id: 'patent 123', url: 'https://example.org/p' } })), /not a patent number/)
})

test('an own-job-record named by a person and street fails', () => {
  expectFail(at(goodItem({ source: { type: 'own-job-record', id: 'Fictional Person, 1 Fake St', url: null } })), /must be a job ID/)
})

test('an own-job-record with a url fails', () => {
  expectFail(at(goodItem({ source: { type: 'own-job-record', id: 'JOB-FX-0009', url: 'https://example.org/job' } })), /must be absent or null for an own-job-record/)
})

test('a published source with no url fails', () => {
  expectFail(at(goodItem({ source: { type: 'gov-report', id: 'FX-REPORT-1', url: null } })), /source\.url is required for a gov-report source/)
})

// ---------- copied text, duplicates, banned text ----------

test('a statement over 400 characters fails', () => {
  expectFail(at(goodItem({ statement: 'Fictional fixture: ' + 'x'.repeat(390) })), /statement: 409 characters, limit 400/)
})

test('two items with the same source and the same statement fail as duplicates', () => {
  const a = goodItem()
  const b = goodItem({ id: 'fx-copy', statement: a.statement.toUpperCase().replace(/:/g, ' -') })
  expectFail({ ...at(a), ...at(b) }, /duplicate of _fixtures\/fx-topic\/fx-(good-item|copy)\.json \(same source id and statement\)/)
})

test('an item naming the standards body fails', () => {
  expectFail(at(goodItem({ statement: 'Fictional fixture: an invented line that says the IICRC wrote something about drying.' })), /standards body named/)
})

test('any file naming a standard number fails', () => {
  expectFail({ ...at(goodItem()), 'README.md': 'Notes copied from S520 section 9.\n' }, /README\.md: standard number named/)
})

// The banned text in every spelling found by the round-1 review of 92d0ed7, and the rest of that class.
const said = s => at(goodItem({ statement: `Fictional fixture: an invented line that mentions ${s} and a made-up drying job.` }))
for (const [label, s] of [
  ['lower case', 's520'], ['hyphen', 'S-520'], ['en dash', 'S\u2013500'], ['space', 's 540'], ['two spaces', 'S  520'],
  ['underscore', 'S_520'], ['full stop', 'S.520'], ['full-width digits', 'S\uFF15\uFF12\uFF10'], ['zero-width space', 'S\u200B520'],
  ['soft hyphen', 'S5\u00AD20'], ['line break', 'S\n520'], ['edition suffix', 's520:2099'], ['trailing letter', 'S520a'], ['ANSI prefix', 'ansi/s500']
]) {
  test(`a standard number typed with ${label} fails`, () => expectFail(said(s), /standard number named/))
}
for (const [label, s] of [
  ['lower case', 'iicrc'], ['full stops', 'I.I.C.R.C.'], ['spaces', 'I I C R C'], ['full-width letters', '\uFF29\uFF29\uFF23\uFF32\uFF23'],
  ['zero-width space', 'II\u200BCRC'], ['its name in full', 'the Institute of Inspection, Cleaning and Restoration Certification']
]) {
  test(`the standards body typed with ${label} fails`, () => expectFail(said(s), /standards body named/))
}

test('a standard number hidden by a JSON escape fails', () => {
  const item = goodItem()
  const raw = JSON.stringify(item).replace('made-up wall', '\\u0053520 wall')
  expectFail({ [`_fixtures/fx-topic/${item.id}.json`]: raw }, /standard number named \("S520"\)/)
})

test('a standard number escaped inside a repeated key fails', () => {
  const item = goodItem()
  const raw = JSON.stringify(item).replace('{', '{"statement":"Copied from \\u0053520 in a fictional way.",')
  expectFail({ [`_fixtures/fx-topic/${item.id}.json`]: raw }, /standard number named/)
})

test('a standard number in a file name fails', () => {
  expectFail({ ...at(goodItem()), 'fx-topic/s520.txt': 'fictional\n' }, /s520\.txt: standard number named/)
})

test('ordinary numbers and words near the banned forms pass', () => {
  const { code, out } = runOn(said('samples of 500 mL, S5 and S50 and S5200 labels, gas 520 and S = 500 square metres'))
  assert.equal(code, 0, out)
})

test('a file that is not valid JSON fails', () => {
  expectFail({ ...at(goodItem()), '_fixtures/fx-topic/fx-broken.json': '{ "id": ' }, /fx-broken\.json: not valid JSON/)
})

// ---------- the check always runs (round-1 review of 92d0ed7: a symlinked start path exited 0 unchecked) ----------

test('started through a symlinked path, a bad store still fails and a good one is still counted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ip-evidence-link-'))
  try {
    const link = join(dir, 'linked-scripts')
    symlinkSync(dirname(SCRIPT), link)
    const viaLink = join(link, 'check-ip-evidence.mjs')
    const item = goodItem()
    const store = join(dir, 'store')
    mkdirSync(join(store, '_fixtures', 'fx-topic'), { recursive: true })
    const file = join(store, '_fixtures', 'fx-topic', `${item.id}.json`)
    writeFileSync(file, JSON.stringify({ ...item, source: { ...item.source, type: 'memory' } }))
    const bad = spawnSync(process.execPath, [viaLink, '--root', store], { encoding: 'utf8' })
    assert.equal(bad.status, 1, `expected exit 1, got ${bad.status}\n${bad.stdout}\n${bad.stderr}`)
    assert.match(bad.stderr, /that is a lead, not evidence/)
    writeFileSync(file, JSON.stringify(item))
    const good = spawnSync(process.execPath, [viaLink, '--root', store], { encoding: 'utf8' })
    assert.equal(good.status, 0, good.stderr)
    assert.match(good.stdout, /1 item\(s\)/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

for (const args of [['--root=/nowhere'], ['--root'], ['--rot', '/nowhere'], ['/nowhere']]) {
  test(`arguments "${args.join(' ')}" stop with exit 2 instead of checking the default store`, () => {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
    assert.equal(r.status, 2, `${r.stdout}\n${r.stderr}`)
    assert.match(r.stderr, /usage/)
  })
}

// ---------- placement ----------

test('a file name that does not match the id fails', () => {
  expectFail({ '_fixtures/fx-topic/fx-other-name.json': goodItem() }, /file is named fx-other-name\.json but id is "fx-good-item"/)
})

test('a topic that does not match its folder fails', () => {
  expectFail(at(goodItem({ topic: 'fx-elsewhere' })), /does not match its folder "fx-topic"/)
})

test('a fixture without the fx- prefix fails', () => {
  expectFail(at(goodItem({ id: 'real-looking-id' })), /fixture id "real-looking-id" must start with "fx-"/)
})

test('a fictional fx- item outside _fixtures fails', () => {
  expectFail(at(goodItem(), 'fx-topic'), /starts with "fx-" but sits outside _fixtures/)
})

test('a stray file in the store fails', () => {
  expectFail({ ...at(goodItem()), 'fx-topic/notes.txt': 'fictional notes\n' }, /unexpected file/)
})

// ---------- cross-check by more than one model family (Phill, 19/12/2026) ----------

const by = (...fams) => fams.map(f => ({ family: f, model: `fixture-${f}-model`, at: '2026-12-01' }))

test('Claude alone fails: one family', () => {
  expectFail(at(goodItem({ verified_by: by('claude') })), /verified_by has 1 model family \(claude\); at least 2 distinct families/)
})

test('Claude twice fails: still one family, and no non-Claude family', () => {
  expectFail(at(goodItem({ verified_by: by('claude', 'claude') })), /no non-Claude family/)
})

test('one non-Claude family alone fails', () => {
  expectFail(at(goodItem({ verified_by: by('gpt') })), /verified_by has 1 model family \(gpt\)/)
})

test('two non-Claude families pass', () => {
  const { code, out } = runOn(at(goodItem({ verified_by: by('gemini', 'grok') })))
  assert.equal(code, 0, out)
})

test('a human reviewer alone passes', () => {
  const { code, out } = runOn(at(goodItem({ verified_by: by('human') })))
  assert.equal(code, 0, out)
})

test('Claude plus a human reviewer passes', () => {
  const { code, out } = runOn(at(goodItem({ verified_by: by('claude', 'human') })))
  assert.equal(code, 0, out)
})

test('the old single-string verified_by fails', () => {
  expectFail(at(goodItem({ verified_by: 'fixture' })), /verified_by: expected array, got string/)
})

test('an empty verified_by fails', () => {
  expectFail(at(goodItem({ verified_by: [] })), /verified_by: 0 entries, minimum 1/)
})

test('a family outside the list fails', () => {
  expectFail(at(goodItem({ verified_by: [...by('claude'), { family: 'memory', model: 'x1', at: '2026-12-01' }] })), /verified_by\[1\]\.family: "memory" is not one of/)
})

test('a verifier entry without a date fails', () => {
  expectFail(at(goodItem({ verified_by: [...by('claude'), { family: 'gpt', model: 'x1' }] })), /verified_by\[1\]\.at: required field missing/)
})

test('a verifier entry dated in the future fails', () => {
  expectFail(at(goodItem({ verified_by: [...by('claude'), { family: 'gpt', model: 'x1', at: '2099-01-01' }] })), /verified_by\[1\]\.at "2099-01-01" is in the future/)
})

test('a verifier entry with an impossible date fails', () => {
  expectFail(at(goodItem({ verified_by: [...by('claude'), { family: 'gpt', model: 'x1', at: '2026-13-01' }] })), /verified_by\[1\]\.at "2026-13-01" is not a real date/)
})

// ---------- Australian and New Zealand jurisdiction (Phill, 19/12/2026) ----------

test('an item with no jurisdiction fails', () => {
  const item = goodItem()
  delete item.jurisdiction
  expectFail(at(item), /jurisdiction: required field missing/)
})

test('a jurisdiction outside AU, NZ, AU+NZ and international fails', () => {
  expectFail(at(goodItem({ jurisdiction: 'US' })), /jurisdiction: "US" is not one of/)
})

test('an international item with no jurisdiction_note fails', () => {
  expectFail(at(goodItem({ jurisdiction: 'international' })), /jurisdiction is "international" but jurisdiction_note is missing/)
})

test('an international item with a blank jurisdiction_note fails', () => {
  expectFail(at(goodItem({ jurisdiction: 'international', jurisdiction_note: '            ' })), /jurisdiction_note is missing/)
})

test('an international item marked "not yet checked for AU/NZ" passes', () => {
  const { code, out } = runOn(at(goodItem({ jurisdiction: 'international', jurisdiction_note: 'not yet checked for AU/NZ' })))
  assert.equal(code, 0, out)
})

test('AU and NZ are counted separately per topic', () => {
  const mk = (id, jurisdiction, extra = {}) => goodItem({ id, jurisdiction, statement: `Fictional fixture: invented statement number ${id} about a made-up drying job.`, ...extra })
  const files = {
    ...at(mk('fx-au-only', 'AU')),
    ...at(mk('fx-nz-only', 'NZ')),
    ...at(mk('fx-both', 'AU+NZ')),
    ...at(mk('fx-both-two', 'AU+NZ')),
    ...at(mk('fx-elsewhere', 'international', { jurisdiction_note: 'not yet checked for AU/NZ' }))
  }
  const { code, out } = runOn(files)
  assert.equal(code, 0, out)
  // columns: items, gems, AU, NZ, intl
  assert.match(out, /_fixtures\/fx-topic\s+5\s+5\s+3\s+3\s+1\b/, out)
})

test('an NZ-only topic shows 0 for AU', () => {
  const { code, out } = runOn(at(goodItem({ jurisdiction: 'NZ' })))
  assert.equal(code, 0, out)
  assert.match(out, /_fixtures\/fx-topic\s+1\s+1\s+0\s+1\s+0\b/, out)
})
