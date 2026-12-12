// UNI-3904: after a 409 id_taken, the browser renumbers only its own unsaved new jobs and findings whose ids are taken,
// above everything the organisation holds, and rewrites every pointer to them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renumberTaken } from '../../lib/renumber.ts'

const base = () => ({
  jobs: [{ id: 'CL-2026-004', name: 'new here' }, { id: 'CL-2026-003', name: 'saved here' }],
  records: [{ id: 'DOC-010', jobId: 'CL-2026-004' }, { id: 'DOC-009', jobId: 'CL-2026-003' }],
  findings: [{ id: 'F-07', jobId: 'CL-2026-004' }, { id: 'F-06', jobId: 'CL-2026-003' }, { id: 'F-08', jobId: 'CL-2026-004' }],
  selectedJobId: 'CL-2026-004',
  reviewed: { 'CL-2026-004': ['Findings'], 'CL-2026-003': ['Scope & purpose'] },
  requested: ['F-07', 'F-06'],
  credits: 0,
})
const saved = { jobs: new Set(['CL-2026-003']), findings: new Set(['F-06']) }

test('a taken new job and its pointers move to the next free number for its year', () => {
  const out = renumberTaken(base(), saved, { jobs: ['CL-2026-003', 'CL-2026-004', 'CL-2026-005'], findings: [] })
  assert.deepEqual(out.jobs.map(j => j.id), ['CL-2026-006', 'CL-2026-003'])
  assert.deepEqual(out.records.map(r => r.jobId), ['CL-2026-006', 'CL-2026-003'])
  assert.deepEqual(out.findings.map(f => f.jobId), ['CL-2026-006', 'CL-2026-003', 'CL-2026-006'])
  assert.equal(out.selectedJobId, 'CL-2026-006')
  assert.deepEqual(Object.keys(out.reviewed).sort(), ['CL-2026-003', 'CL-2026-006'])
  assert.equal(out.credits, 0, 'other fields are kept')
})

test('taken new findings move above every held and local number; untaken ones keep their ids', () => {
  const out = renumberTaken(base(), saved, { jobs: [], findings: ['F-06', 'F-07', 'F-20'] })
  assert.deepEqual(out.findings.map(f => f.id), ['F-21', 'F-06', 'F-08'])
  assert.deepEqual(out.requested, ['F-21', 'F-06'])
})

test('two taken new findings get two different new numbers', () => {
  const out = renumberTaken(base(), saved, { jobs: [], findings: ['F-07', 'F-08'] })
  const ids = out.findings.map(f => f.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(ids, ['F-09', 'F-06', 'F-10'])
})

test('an item this tab already saved is never renumbered, even if the server lists it', () => {
  const s = base()
  const out = renumberTaken(s, saved, { jobs: ['CL-2026-003'], findings: ['F-06'] })
  assert.equal(out, s, 'nothing to change returns the same store')
})
