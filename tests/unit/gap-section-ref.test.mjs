// The summary must send the reader to the gaps section by its title, never by a number: the printed report renumbers
// its sections when a job has no sampling records, so a fixed "Section 8" pointed at the wrong place (UNI-3911).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { templateDraft, GAPS_SECTION_TITLE } from '../../lib/report-draft.ts'

const req = {
  job: { id: 'CL-2026-001', name: 'Example Street kitchen', address: '1 Example Street', client: 'Fictional Client', incidentDate: '01 Jan 2026', description: 'Fictional job.' },
  records: [{ id: 'DOC-001', name: 'Moisture log', type: 'Moisture log', date: '02 Jan 2026', status: 'Received', excerpt: 'Raw readings.' }],
  findings: [{ id: 'F-01', title: 'Wet wall', body: 'Fictional.', status: 'Needs review', support: ['DOC-001'], conflict: [], gap: 'No invoice.', question: 'Who holds the invoice?', holder: 'Owner' }],
}

test('the summary names the gaps section and quotes no section number', () => {
  const summary = templateDraft(req).executiveSummary
  assert.doesNotMatch(summary, /Section \d/i)
  assert.ok(summary.includes(`“${GAPS_SECTION_TITLE}”`), summary)
})

test('the printed report titles the gaps section with the same shared title', () => {
  const doc = readFileSync(new URL('../../components/report-document.tsx', import.meta.url), 'utf8')
  assert.match(doc, /<H no=\{n\(8\)\}>\{GAPS_SECTION_TITLE\}<\/H>/)
  assert.doesNotMatch(doc, />Information gaps and next steps</)
})
