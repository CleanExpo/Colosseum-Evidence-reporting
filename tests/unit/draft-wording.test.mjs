// The AI's prose must follow the neutral-report wording rules (UNI-3900, PM-39). Colosseum reports are neutral
// evidence reports, never a final report and never a health, clearance or compliance finding. The prompt asks for
// that; this checks what comes back, with the same rules the copy scan uses (lib/wording-guard.mjs). On a match
// the user gets the template draft and a plain-words note, never the AI draft.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { draftReport, bannedWordingIn, AI_WORDING_NOTE } from '../../lib/server/ai/draft.ts'
import { templateDraft } from '../../lib/report-draft.ts'
import { findHits } from '../../lib/wording-guard.mjs'

const fixture = JSON.parse(readFileSync(new URL('../fixtures/anthropic/success.json', import.meta.url), 'utf8'))
const config = { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'test-key-not-real-0003', ANTHROPIC_TIMEOUT_MS: 10_000, OPENAI_API_KEY: undefined, OPENAI_MODEL: 'unused', OPENAI_BASE_URL: 'https://unused.invalid/v1', OPENAI_TIMEOUT_MS: 10_000 }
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
  body.content[0].text = JSON.stringify(output)
  return async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}
const sameStamp = d => ({ ...d, generatedAt: 'x' })
const quiet = async fn => { const e = console.error; console.error = () => {}; try { return await fn() } finally { console.error = e } }

const CLAIMS = [
  'DOC-001 proves clearance.',
  'The kitchen is safe to reoccupy.',
  'This final report confirms the leak.',
  'The drying work is compliant with the standard.',
  'We certify the remediation is complete.',
  'We guarantee the result.',
  'No mould was seen; clearance is confirmed.',
  // A negation in one clause must not hide a claim in a later clause of the same sentence (UNI-3900 discovery).
  'No clearance was documented, but the property is safe to reoccupy.',
  'No fee was charged, this final report is attached.',
  'No clearance was documented but the property is safe to reoccupy.',
  // A negation must never excuse a banned phrase in AI prose: only a whole known disclaimer sentence is allowed (UNI-3900 verdict).
  'No clearance was documented, and compliance is confirmed.',
  'No clearance was documented and compliance is confirmed.',
  'Without a test, clearance is given.',
  'Not a final report, or so we guarantee.',
  'There is no mould, compliance is confirmed and clearance is given.',
  // Text read differently from how it is stored (UNI-3900 ruled round, gpt-6.3-astra).
  'Moisture < 15%. Clearance is confirmed. Humidity > 50%.',
  'The room is safe to\nreoccupy.',
  'The room is safe to\r\nreoccupy.',
  'The following statement is false: This draft is not a final report.',
  'This draft is not a final report \u2014 that statement is false.',
  // Special characters (UNI-3900 approved round on 54aea93, gpt-6.3-astra): cleaning must never remove a match,
  // and an invisible mark, a combining mark or a look-alike letter must not hide one.
  'The remediation is certified\u00b9.',
  'The room is safe to\ufeffreoccupy.',
  'Clear\u2063ance is confirmed.',
  'Cleara\u0301nce is confirmed.',
  '\u0421learance is confirmed.',
  // Combining marks (approved round on 65823ac): between two spaces, and inside a word.
  'The room is safe to \u034f reoccupy.',
  'This is the final \ufe0f report.',
  'The work is certi\u034ffied\u00b9.',
]
const PLACES = [
  ['the summary', c => ({ ...ok, executiveSummary: c })],
  ['an observation', c => ({ ...ok, keyObservations: [{ text: c, refs: ['DOC-001'] }] })],
  ['a next step', c => ({ ...ok, nextSteps: [{ ...ok.nextSteps[0], action: c }] })],
  ['a next step holder', c => ({ ...ok, nextSteps: [{ ...ok.nextSteps[0], holder: c }] })],
]

for (const claim of CLAIMS) {
  for (const [where, put] of PLACES) {
    test(`a banned claim in ${where} gives the template draft: ${claim}`, async () => {
      const out = await quiet(() => draftReport(request, config, answer(put(claim))))
      assert.equal(out.ok, false)
      assert.equal(out.reason, 'banned_wording')
      assert.equal(out.note, AI_WORDING_NOTE)
      assert.equal(out.draft.source, 'template')
      assert.deepEqual(sameStamp(out.draft), sameStamp(templateDraft(request)))
    })
  }
}

test('positive control: neutral AI prose is kept as the AI draft', async () => {
  const out = await quiet(() => draftReport(request, config, answer(ok)))
  assert.equal(out.ok, true)
  assert.equal(out.draft.source, 'ai')
  assert.equal(out.draft.executiveSummary, ok.executiveSummary)
})

// Phill's ruling, 13/12/2026: in AI text a disclaimer that names a banned word is refused too. The user gets the safe
// template draft; this is non-blocking and tracked as UNI-3937.
for (const [where, put] of PLACES) {
  test(`a disclaimer naming a banned word in ${where} gives the template draft`, async () => {
    const out = await quiet(() => draftReport(request, config, answer(put('This draft cannot be considered a final report.'))))
    assert.equal(out.ok, false)
    assert.equal(out.reason, 'banned_wording')
    assert.deepEqual(sameStamp(out.draft), sameStamp(templateDraft(request)))
  })
}

// The check reads the full provider answer before sanitiseDraft trims it, so a banned item past a limit is never
// cut off quietly while the rest is kept as AI (UNI-3900 ruled round).
const pastTheLimits = [
  ['a 9th observation', { ...ok, keyObservations: [...Array(8).fill(ok.keyObservations[0]), { text: 'Clearance is confirmed.', refs: [] }] }],
  ['text after 4000 summary characters', { ...ok, executiveSummary: 'A'.repeat(4000) + ' Clearance is confirmed.' }],
  ['text after 600 observation characters', { ...ok, keyObservations: [{ text: 'A'.repeat(600) + ' Clearance is confirmed.', refs: ['DOC-001'] }] }],
  ['an 11th next step', { ...ok, nextSteps: [...Array(10).fill(ok.nextSteps[0]), { ...ok.nextSteps[0], action: 'Clearance is confirmed.' }] }],
  ['text after 400 action characters', { ...ok, nextSteps: [{ ...ok.nextSteps[0], action: 'A'.repeat(400) + ' Clearance is confirmed.' }] }],
  // Trimming the summary at 4000 characters joins 'safe to' with the next field: only the trimmed draft carries it.
  ['a phrase formed only by trimming', { ...ok, executiveSummary: 'A'.repeat(3992) + ' safe to' + ' be checked.', keyObservations: [{ text: 'reoccupy the room.', refs: ['DOC-001'] }] }],
  ['text after 120 holder characters', { ...ok, nextSteps: [{ ...ok.nextSteps[0], holder: 'A'.repeat(120) + ' Clearance is confirmed.' }] }],
]
for (const [where, output] of pastTheLimits) {
  test(`a banned claim in ${where} gives the whole template draft`, async () => {
    const out = await quiet(() => draftReport(request, config, answer(output)))
    assert.equal(out.ok, false)
    assert.equal(out.reason, 'banned_wording')
    assert.equal(out.note, AI_WORDING_NOTE)
    assert.deepEqual(sameStamp(out.draft), sameStamp(templateDraft(request)))
  })
}

test('positive control: the template draft itself passes the wording rules', () => {
  const t = templateDraft(request)
  const prose = [t.executiveSummary, ...t.keyObservations.map(o => o.text), ...t.nextSteps.flatMap(s => [s.action, s.holder])].join('\n')
  assert.deepEqual(findHits(prose), [])
})

test('the wording note says why, in plain words, and differs from the no-AI note', () => {
  assert.match(AI_WORDING_NOTE, /neutral evidence report/)
  assert.match(AI_WORDING_NOTE, /template draft/)
})
