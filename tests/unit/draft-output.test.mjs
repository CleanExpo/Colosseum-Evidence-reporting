// Design guards for what the AI returns (UNI-3887, discovery round 2).
// 1. The model's output is parsed by one schema (DraftOutputSchema). A wrong type, a missing list or an empty
//    summary is invalid output: the user gets the template draft, never a half-made AI draft.
// 2. Any identifier-shaped token in the AI prose (letters, a hyphen, then a part with a digit) must be an id the
//    request holds: the job, a record or a finding. Allow-list, so a new id shape cannot slip past a pattern.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { draftReport, unknownIdentifiers, AI_UNAVAILABLE_NOTE } from '../../lib/server/ai/draft.ts'
import { DraftOutputSchema, DRAFT_SCHEMA } from '../../lib/server/ai/provider.ts'

const fixture = JSON.parse(readFileSync(new URL('../fixtures/anthropic/success.json', import.meta.url), 'utf8'))
const config = { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test-key-not-real-0002', ANTHROPIC_TIMEOUT_MS: 10_000, OPENAI_API_KEY: undefined, OPENAI_MODEL: 'unused', OPENAI_BASE_URL: 'https://unused.invalid/v1', OPENAI_TIMEOUT_MS: 10_000 }
const request = {
  job: { id: 'CL-2026-001', name: 'Example Street kitchen', address: '1 Example Street', client: 'Fictional Client', incidentDate: '01 Jan 2026', description: 'Fictional job.' },
  records: [
    { id: 'DOC-001', name: 'Moisture log', type: 'Moisture log', date: '02 Jan 2026', status: 'Received', excerpt: 'Raw readings.' },
    { id: 'DOC-002', name: 'Contractor note', type: 'Note', date: '03 Jan 2026', status: 'Received', excerpt: 'Reported burst pipe.' },
  ],
  findings: [{ id: 'F-01', title: 'Leak reported', body: 'Reported.', status: 'Under review', support: ['DOC-002'], conflict: [], gap: '', question: '', holder: '' }],
}
const ok = { executiveSummary: 'Two records were reviewed (DOC-001, DOC-002) for CL-2026-001.', keyObservations: [{ text: 'Finding F-01 rests on DOC-002.', refs: ['DOC-002'] }], nextSteps: [{ action: 'Ask for the re-entry note.', holder: 'Owner', priority: 'Low', refs: ['DOC-001'] }] }

function answer(output) {
  const body = structuredClone(fixture.body)
  body.content[0].text = typeof output === 'string' ? output : JSON.stringify(output)
  return async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}
const quiet = async fn => { const e = console.error; console.error = () => {}; try { return await fn() } finally { console.error = e } }
const assertTemplate = out => {
  assert.equal(out.ok, false)
  assert.equal(out.reason, 'invalid_output')
  assert.equal(out.note, AI_UNAVAILABLE_NOTE)
  assert.equal(out.draft.source, 'template')
}

test('positive control: a well-formed draft naming only held ids is kept as the AI draft', async () => {
  const out = await quiet(() => draftReport(request, config, answer(ok)))
  assert.equal(out.ok, true)
  assert.equal(out.draft.source, 'ai')
  assert.equal(out.draft.keyObservations.length, 1)
})

test('positive control: a trailing full stop after a held id is not an unknown id', () => {
  assert.deepEqual(unknownIdentifiers({ ...ok, executiveSummary: 'See DOC-001.' }, request), [])
})

for (const [name, output] of [
  ['a number for the summary', { ...ok, executiveSummary: 42 }],
  ['a missing observations list', { executiveSummary: ok.executiveSummary, nextSteps: ok.nextSteps }],
  ['a missing next-steps list', { executiveSummary: ok.executiveSummary, keyObservations: ok.keyObservations }],
  ['an empty summary', { ...ok, executiveSummary: '   ' }],
  ['no observations at all', { ...ok, keyObservations: [] }],
  ['an observation with a number for text', { ...ok, keyObservations: [{ text: 7, refs: [] }] }],
  ['a next step with an unknown priority', { ...ok, nextSteps: [{ ...ok.nextSteps[0], priority: 'Urgent' }] }],
  ['a next step without a holder', { ...ok, nextSteps: [{ action: 'Ask.', priority: 'Low', refs: [] }] }],
  ['refs that are not a list of text', { ...ok, keyObservations: [{ text: 'See DOC-001.', refs: 'DOC-001' }] }],
  ['an extra top-level field', { ...ok, verdict: 'Safe' }],
  ['an array instead of an object', [ok]],
]) {
  test(`malformed AI output gives the template draft: ${name}`, async () => {
    assertTemplate(await quiet(() => draftReport(request, config, answer(output))))
  })
}

for (const [name, text] of [
  ['a letter suffix on a held id', 'See DOC-999A.'],
  ['a suffix on a held id', 'See DOC-001A for the cause.'],
  ['a dotted sub-id', 'See DOC-001.1 for the cause.'],
  ['another id prefix', 'REC-999 confirms the source.'],
  ['a lowercase id', 'see rec-12 for the reading.'],
  ['an unknown finding id', 'Finding F-09 is confirmed.'],
  ['an underscore id', 'See DOC_999 for the cause.'],
  ['a long other prefix', 'LONGRECORDCODE-999 confirms the source.'],
  ['a spaced id', 'See DOC 999 for the cause.'],
  ['an unseparated id', 'See DOC999 for the cause.'],
  ['a very long prefix', 'ABCDEFGHIJKLMNOPQRSTU-999 confirms the source.'],
]) {
  test(`an unheld identifier in the AI prose gives the template draft: ${name}`, async () => {
    const out = await quiet(() => draftReport(request, config, answer({ ...ok, executiveSummary: text })))
    assertTemplate(out)
    assert.ok(!JSON.stringify(out.draft).includes(text), 'the AI text must not reach the draft')
  })
}

test('the schema sent to the provider and the schema the answer is parsed with agree on fields and priorities', () => {
  const zodJson = DraftOutputSchema.toJSONSchema()
  assert.deepEqual([...zodJson.required].sort(), [...DRAFT_SCHEMA.required].sort())
  assert.deepEqual([...zodJson.properties.keyObservations.items.required].sort(), [...DRAFT_SCHEMA.properties.keyObservations.items.required].sort())
  assert.deepEqual([...zodJson.properties.nextSteps.items.required].sort(), [...DRAFT_SCHEMA.properties.nextSteps.items.required].sort())
  assert.deepEqual(zodJson.properties.nextSteps.items.properties.priority.enum, DRAFT_SCHEMA.properties.nextSteps.items.properties.priority.enum)
})
