// The report-draft request schema is the one owner of the request shape. Any body it accepts must build a template
// draft without throwing; anything it cannot make safe is refused (422 in the route), never a crash.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DraftRequestSchema } from '../../lib/server/ai/request.ts'
import { templateDraft, toDraftRequest } from '../../lib/report-draft.ts'
import { initialJobs, initialRecords, initialFindings } from '../../lib/demo-data.ts'

const full = {
  job: { id: 'CL-2026-001', name: 'Example Street kitchen', address: '1 Example Street', client: 'Fictional Client', incidentDate: '01 Jan 2026', description: 'Fictional job.' },
  records: [{ id: 'DOC-001', name: 'Moisture log', type: 'Moisture log', date: '02 Jan 2026', status: 'Received', excerpt: 'Raw readings.' }],
  findings: [{ id: 'F-01', title: 'Wet wall', body: 'Fictional.', status: 'Needs review', support: ['DOC-001'], conflict: [], gap: 'No invoice.', question: 'Who holds the invoice?', holder: 'Owner' }],
}

const accepts = body => DraftRequestSchema.safeParse(body).success

test('a complete request is accepted and builds a template draft', () => {
  const parsed = DraftRequestSchema.parse(full)
  assert.ok(templateDraft(parsed).executiveSummary.length > 0)
})

test('every demo job, sent the way the app sends it, is accepted (positive control)', () => {
  for (const job of initialJobs) {
    const body = toDraftRequest(job, initialRecords.filter(r => r.jobId === job.id), initialFindings.filter(f => f.jobId === job.id), 'Fictional Org')
    const parsed = DraftRequestSchema.safeParse(body)
    assert.ok(parsed.success, `${job.id}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues.slice(0, 3))}`)
    assert.doesNotThrow(() => templateDraft(parsed.data))
  }
  assert.ok(initialJobs.length > 0)
})

test('the sparse body from the review is refused, not crashed on', () => {
  assert.equal(accepts({ job: { id: 'CL-2026-001' }, records: [{}], findings: [] }), false)
})

// Remove each field in turn, and set each to the wrong type in turn. Whatever the schema accepts must draft.
const paths = []
for (const k of Object.keys(full.job)) paths.push(['job', k])
for (const k of Object.keys(full.records[0])) paths.push(['records', 0, k])
for (const k of Object.keys(full.findings[0])) paths.push(['findings', 0, k])

for (const path of paths) {
  for (const [label, value] of [['missing', undefined], ['a number', 42], ['null', null]]) {
    test(`${path.join('.')} ${label}: refused, or accepted and drafts without throwing`, () => {
      const body = structuredClone(full)
      let at = body
      for (const p of path.slice(0, -1)) at = at[p]
      if (value === undefined) delete at[path.at(-1)]
      else at[path.at(-1)] = value
      const parsed = DraftRequestSchema.safeParse(body)
      if (parsed.success) assert.doesNotThrow(() => templateDraft(parsed.data))
    })
  }
}

test('unknown keys are dropped, so nothing extra is sent to an AI provider', () => {
  const parsed = DraftRequestSchema.parse({ ...full, secretNotes: 'x', job: { ...full.job, ownerPhone: '0400 000 000' } })
  assert.equal('secretNotes' in parsed, false)
  assert.equal('ownerPhone' in parsed.job, false)
})
