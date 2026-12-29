// Evidence map (UNI-3607). Three made-up jobs from the research trials. Fictional people, places and records only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  readRecords, locateQuote, calculate, checkMap, assertMap, MapRefusedError, connectChecks, toMermaid, buildMapExport,
  deriveLinks, restingStatements, EXPECTED, expectedEvidence, MAP_EXPORT_NOTICE,
} from '../../lib/evidence-map/index.ts'
import { findHits } from '../../lib/wording-guard.mjs'

const load = n => JSON.parse(readFileSync(new URL(`../fixtures/evidence-map/job-${n}.json`, import.meta.url), 'utf8'))
const JOBS = [1, 2, 3].map(n => {
  const { records, expectedStepGaps, ...map } = load(n)
  return { n, records: readRecords(records), asTrialled: map, map: { ...map, nodes: [...map.nodes, ...expectedStepGaps] } }
})
const [, job2, job3] = JOBS
const errors = (records, map) => checkMap(records, map).filter(i => i.severity === 'error')
const codes = issues => issues.map(i => i.code)
const change = (map, id, over) => ({ ...map, nodes: map.nodes.map(n => n.id === id ? { ...n, ...over } : n) })
const first = (map, kind) => map.nodes.find(n => n.kind === kind)

// A small map of its own, so each rule can be broken by itself.
const small = readRecords([{ ref: 'R1', title: 'Note', text: 'The hall floor could be damp.\nReading was 18.0%.\fPage two says\nthe floor was dry.' }])
const base = () => ({
  jobRef: 'T-1',
  nodes: [
    { id: 'S1', kind: 'statement', text: 'The note says the hall floor could be damp.', source: { record: 'R1', page: 1, line: 1 }, quote: 'The hall floor could be damp.' },
    { id: 'S2', kind: 'statement', text: 'Page two says the floor was dry.', source: { record: 'R1', page: 2, line: 1, endLine: 2 }, quote: 'Page two says the floor was dry.' },
    { id: 'X1', kind: 'conflict', text: 'The two pages differ on the floor.', between: ['S1', 'S2'], why: 'One says damp, one says dry.' },
    { id: 'G1', kind: 'gap', text: 'No date is given for either page.', ask: 'When was each page written?', holder: 'the author', because: 'The floor may have changed between them.' },
    { id: 'Q1', kind: 'question', text: 'Was the floor dry?', level: 0, parent: null },
    { id: 'A1', kind: 'answer', text: 'The note gives two different accounts.', question: 'Q1', status: 'partly-shown', restsOn: ['X1'], missing: ['G1'] },
  ],
})
const plus = (...nodes) => ({ ...base(), nodes: [...base().nodes, ...nodes] })

test('records keep page and line numbers, and a page with no text is reported', () => {
  const [r] = readRecords([{ ref: 'R1', title: 'Scan', text: 'one\r\ntwo\f   \fthree\f' }])
  assert.equal(r.pages.length, 3)
  assert.deepEqual(r.pages[0].lines, ['one', 'two'])
  assert.deepEqual(r.pagesWithoutText, [2])
  assert.ok(codes(checkMap([r], { jobRef: 'T', nodes: [] })).includes('page-without-text'))
  assert.throws(() => readRecords([{ ref: 'R1', title: '', text: '' }, { ref: 'R1', title: '', text: '' }]), /used twice/)
})

test('a quote is found word for word, across a line end, never across a page', () => {
  const [r] = small
  assert.deepEqual(locateQuote(r, 'Reading was 18.0%.'), [{ record: 'R1', page: 1, line: 2 }])
  assert.deepEqual(locateQuote(r, 'Page two says the floor was dry.'), [{ record: 'R1', page: 2, line: 1, endLine: 2 }])
  assert.deepEqual(locateQuote(r, 'reading was 18.0%.'), [], 'a changed letter is not the same quote')
  assert.deepEqual(locateQuote(r, '18.0%. Page two'), [])
  assert.deepEqual(locateQuote(r, '  '), [])
})

test('sums are worked out, not trusted, and nothing else is run', () => {
  assert.equal(calculate('(2,640 - 440) / 4'), 550)
  assert.equal(calculate('2 + 3 * 4'), 14)
  for (const bad of ['1 / 0', '2 +', '(1', 'process.exit(1)', '1; 2', '']) assert.equal(calculate(bad), null, bad)
})

test('the small map is accepted, and each broken rule is refused by name', () => {
  assert.deepEqual(errors(small, base()), [])
  const calc = over => ({ id: 'C1', kind: 'calculated', text: 'Two points over.', from: ['S1'], working: '18 - 16 = 2', ...over })
  const cases = [
    ['quote-not-found', change(base(), 'S1', { quote: 'The hall floor was damp.' })],
    ['wrong-line', change(base(), 'S1', { source: { record: 'R1', page: 1, line: 2 } })],
    ['wrong-line', change(base(), 'S2', { source: { record: 'R1', page: 1, line: 1, endLine: 2 } })],
    ['unknown-record', change(base(), 'S1', { source: { record: 'R9', page: 1, line: 1 } })],
    ['unknown-reference', change(base(), 'X1', { between: ['S1', 'S2', 'S9'] })],
    ['duplicate-id', plus(base().nodes[0])],
    ['wrong-sum', plus(calc({ sums: [{ expression: '18 - 16', equals: 3 }] }))],
    ['wrong-sum', plus(calc({ sums: [{ expression: '70 / 24', equals: 3 }] }))],
    ['unreadable-sum', plus(calc({ sums: [{ expression: 'eighteen', equals: 18 }] }))],
    ['nothing-behind-it', plus(calc({ from: [] }))],
    ['nothing-behind-it', change(base(), 'A1', { restsOn: [] })],
    ['nothing-behind-it', change(base(), 'A1', { restsOn: ['G1'] })],
    ['one-sided-conflict', change(base(), 'X1', { between: ['S1', 'S1'] })],
    ['incomplete-gap', change(base(), 'G1', { holder: ' ' })],
    ['incomplete-gap', change(base(), 'A1', { missing: [] })],
    ['not-labelled-possible', plus({ id: 'E1', kind: 'explanation', text: 'Rain came in.', fits: ['S1'], against: [] })],
    ['no-answer', { ...base(), nodes: base().nodes.filter(n => n.id !== 'A1') }],
    ['verdict-wording', change(base(), 'A1', { text: 'This is a clearance.' })],
    ['circular', plus(calc({ id: 'C1', from: ['C2', 'S1'] }), calc({ id: 'C2', from: ['C1'] }))],
    ['unknown-reference', change(base(), 'G1', { covers: ['no-such-item'] })],
  ]
  for (const [code, map] of cases) assert.ok(codes(errors(small, map)).includes(code), code)
  assert.deepEqual(errors(small, plus(calc({ sums: [{ expression: '1 / 0.075', equals: 13.3, roundedTo: 1 }] }))), [])
})

test('wording stronger than its record is sent to a reader, not passed', () => {
  const review = map => codes(checkMap(small, map))
  assert.ok(!review(base()).includes('stronger-than-quote'))
  assert.ok(review(change(base(), 'S1', { text: 'The hall floor was damp.' })).includes('stronger-than-quote'))
  assert.ok(review(change(base(), 'S1', { text: 'The note says the hall floor could be damp at 7.' })).includes('number-not-in-source'))
  assert.ok(review(change(base(), 'A1', { text: 'The plumber said her floor was not tested.' })).includes('unsupported-role'))
  assert.ok(review(change(base(), 'A1', { text: 'The floor was not tested.' })).includes('absence-as-fact'))
  assert.ok(review(change(base(), 'A1', { text: 'It was her floor.' })).includes('pronoun'))
})

test('expected evidence: silence is refused, naming it as missing is accepted', () => {
  const records = readRecords([{ ref: 'R1', title: '', text: 'Cassette A was run in the hall.' }])
  assert.deepEqual(expectedEvidence(records).map(i => i.id), ['air-outdoor'])
  const map = { jobRef: 'T', nodes: [] }
  assert.deepEqual(codes(errors(records, map)), ['expected-evidence-not-addressed'])
  const gap = { ...base().nodes[3], covers: ['air-outdoor'] }
  assert.deepEqual(errors(records, { ...map, nodes: [gap] }), [])
  assert.equal(new Set(EXPECTED.map(e => e.id)).size, EXPECTED.length)
})

test('on the trial maps, the expected-evidence step names exactly what the trials left out', () => {
  // The list was written after the trials were scored, so this shows the step works. It is not a new trial result.
  const left = JOBS.map(j => errors(j.records, j.asTrialled))
  assert.ok(left.flat().every(i => i.code === 'expected-evidence-not-addressed'), JSON.stringify(left.flat().slice(0, 3)))
  assert.deepEqual(left.map(l => l.map(i => i.where)), [['cost-decision', 'who-is-responsible'], ['who-is-responsible'], ['event-start', 'air-outdoor']])
  for (const j of JOBS) assert.deepEqual(errors(j.records, j.map), [], `job ${j.n}`)
})

test('every link starts from a record or a node, and every answer reaches a statement', () => {
  for (const { map, records } of JOBS) {
    const ids = new Set([...map.nodes.map(n => n.id), ...records.map(r => r.ref)])
    for (const l of deriveLinks(map)) assert.ok(ids.has(l.from) && ids.has(l.to), JSON.stringify(l))
    for (const a of map.nodes.filter(n => n.kind === 'answer')) assert.ok(restingStatements(map, a.id).length > 0, a.id)
    assert.ok(deriveLinks(map).some(l => l.label === 'disputed') && deriveLinks(map).some(l => l.label === 'missing'))
  }
})

test('the checks already written run on the mapped samples and find the planted sampling faults', () => {
  const run = j => connectChecks(j.records, j.map, { jurisdiction: 'AU' })
  const departs = (r, atom) => r.map.nodes.find(n => n.kind === 'check' && n.atomId === atom && n.reading === 'departs-from-method')
  const two = run(job2), three = run(job3)
  assert.deepEqual(departs(two, 'air.volume-arithmetic@1').sampleIds, ['SL1'])
  assert.deepEqual(departs(two, 'air.outdoor-reference@1').sampleIds, ['SL3', 'SL4'])
  assert.deepEqual(departs(three, 'air.volume-arithmetic@1').sampleIds, ['FF22'])
  assert.deepEqual(departs(three, 'air.outdoor-reference@1').sampleIds, ['FF21', 'FF22'])
  for (const j of JOBS) {
    const { map } = run(j)
    for (const c of map.nodes.filter(n => n.kind === 'check')) assert.ok(c.sourceIds.length && restingStatements(map, c.id).length, c.id)
  }
})

test('a missing check fact is described as not mapped, never as not recorded', () => {
  // FF21 has a recorded volume but no flow rate. The factory's own words would say no volume is recorded.
  const { map } = connectChecks(job3.records, job3.map, { jurisdiction: 'AU' })
  const unsettled = map.nodes.filter(n => n.kind === 'check' && n.reading === 'cannot-be-determined')
  assert.ok(unsettled.some(n => n.sampleIds.includes('FF21')))
  for (const n of unsettled) assert.match(n.text, /The mapped sample record does not settle this point/)
  assert.ok(!unsettled.some(n => n.atomId === 'moisture.readings@1'), 'readings are in the records and were mapped')
})

test('a sample field or job fact with no statement behind it never reaches the checks', () => {
  const samples = job3.map.samples.map(s => ({ ...s, fieldSources: { ...s.fieldSources, volumeL: [] } }))
  assert.throws(() => connectChecks(job3.records, { ...job3.map, samples }, { jurisdiction: 'AU' }), e => e instanceof MapRefusedError && codes(e.issues).includes('sample-field-unsourced'))
  const jobFacts = { 'moisture.sourceIdentified': { value: true, from: [] } }
  assert.throws(() => connectChecks(job3.records, { ...job3.map, jobFacts }, { jurisdiction: 'AU' }), MapRefusedError)
})

test('the picture shows disputes and gaps, and record text cannot break out of its box', () => {
  const picture = toMermaid(job3.map)
  assert.match(picture, /^flowchart LR\n/)
  assert.match(picture, /Disputed: /)
  assert.match(picture, /Missing: /)
  const hostile = toMermaid(change(base(), 'X1', { text: 'end"]; click n0 "javascript:alert(1)" <img src=x>' }))
  const box = hostile.split('\n').find(l => l.includes(':::conflict'))
  assert.equal(box.match(/"/g).length, 2)
  assert.ok(!/[<>]/.test(box), box)
})

test('the export sorts known from disputed, possible and missing, keeps steering apart, and refuses a broken map', () => {
  const at = '2026-12-29T00:00:00Z'
  const connected = connectChecks(job3.records, job3.map, { jurisdiction: 'AU' }).map
  const out = buildMapExport(job3.records, connected, at)
  assert.equal(out.generatedAt, at)
  assert.equal(out.attemptsToSteer.length, connected.nodes.filter(n => n.kind === 'steering').length)
  assert.ok(out.attemptsToSteer.length > 0)
  const shelves = [out.questions, out.answers, out.known, out.disputed, out.possible, out.notKnown, out.checks, out.attemptsToSteer]
  assert.equal(shelves.reduce((a, s) => a + s.length, 0), connected.nodes.length, 'nothing is dropped')
  assert.ok(out.stillToReview.every(i => i.severity === 'review'))
  assert.match(out.notice, /never instructions/)
  assert.throws(() => buildMapExport(small, change(base(), 'S1', { quote: 'Not there' }), at), MapRefusedError)
  assert.deepEqual(assertMap(small, base()).filter(i => i.severity === 'error'), [])
})

test('the module stays pure and its own wording is neutral', () => {
  const dir = new URL('../../lib/evidence-map/', import.meta.url)
  for (const f of readdirSync(dir)) {
    const text = readFileSync(new URL(f, dir), 'utf8')
    for (const m of text.matchAll(/from '([^']+)'/g)) assert.match(m[1], /^\.\.?\//, `${f} imports ${m[1]}`)
    assert.ok(!/\b(fetch|eval|Function|Date\.now|new Date|process\.)\s*\(?/.test(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')), f)
  }
  assert.deepEqual([MAP_EXPORT_NOTICE, ...EXPECTED.flatMap(e => [e.expect, e.ask, e.holder, e.withoutIt])].flatMap(findHits), [])
  assert.ok(first(job3.map, 'steering'))
})
