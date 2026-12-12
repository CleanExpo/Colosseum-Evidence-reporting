// UNI-3902: one id format for jobs, records and findings (lib/ids.ts), used by every writer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JobId, RecordId, FindingId, RecordRef, jobId, recordId, findingId, idNumber, idLikeTokens, nextJobId } from '../../lib/ids.ts'
import { initialJobs, initialRecords, initialFindings } from '../../lib/demo-data.ts'
import { DraftRequestSchema } from '../../lib/server/ai/request.ts'

test('positive control: every demo job, record and finding id fits the format', () => {
  for (const j of initialJobs) assert.ok(JobId.safeParse(j.id).success, j.id)
  for (const r of initialRecords) { assert.ok(RecordId.safeParse(r.id).success, r.id); assert.ok(JobId.safeParse(r.jobId).success, r.jobId) }
  for (const f of initialFindings) { assert.ok(FindingId.safeParse(f.id).success, f.id); assert.ok(JobId.safeParse(f.jobId).success, f.jobId) }
})

test('the builders make ids that fit the format, and idNumber reads them back', () => {
  for (const n of [1, 7, 42, 999, 1000, 123456789]) {
    assert.ok(RecordId.safeParse(recordId(n)).success, recordId(n)); assert.equal(idNumber(recordId(n)), n)
    assert.ok(FindingId.safeParse(findingId(n)).success, findingId(n)); assert.equal(idNumber(findingId(n)), n)
    assert.ok(JobId.safeParse(jobId(2026, n)).success, jobId(2026, n))
  }
  assert.equal(recordId(21), 'DOC-021'); assert.equal(findingId(3), 'F-03'); assert.equal(jobId(2025, 41), 'CL-2025-041')
})

for (const [schema, bad] of [
  [RecordId, ['DOC_999', 'LONGRECORDCODE-999', 'DOC-999A', 'DOC-001.1', 'REC-999', 'doc-001', 'DOC-1', 'T-abc123', '']],
  [FindingId, ['F_01', 'F-1', 'FINDING-01', 'F-01A', '']],
  [JobId, ['JOB-1', 'CL-25-041', 'CL-2025-41', 'NOPE-abc', 'CL_2025_041', '']],
]) {
  test(`ids outside the format are refused: ${bad.join(', ')}`, () => {
    for (const id of bad) assert.equal(schema.safeParse(id).success, false, id)
  })
}

test('nextJobId gives the next free number for the year', () => {
  assert.equal(nextJobId([], 2026), 'CL-2026-001')
  assert.equal(nextJobId(['CL-2025-041', 'CL-2026-007', 'CL-2026-003'], 2026), 'CL-2026-008')
})

test('the AI request schema refuses ids outside the format', () => {
  const ok = { job: { id: 'CL-2026-001', name: 'n', address: 'a', client: 'c', incidentDate: 'd', description: 'x' }, records: [{ id: 'DOC-001', name: 'n', type: 't', date: 'd', status: 's' }], findings: [{ id: 'F-01', title: 't', body: 'b', status: 's', support: [], conflict: [], gap: '', question: '', holder: '' }] }
  assert.equal(DraftRequestSchema.safeParse(ok).success, true, 'positive control')
  assert.equal(DraftRequestSchema.safeParse({ ...ok, job: { ...ok.job, id: 'JOB-1' } }).success, false)
  assert.equal(DraftRequestSchema.safeParse({ ...ok, records: [{ ...ok.records[0], id: 'DOC_999' }] }).success, false)
  assert.equal(DraftRequestSchema.safeParse({ ...ok, findings: [{ ...ok.findings[0], id: 'F_01' }] }).success, false)
  assert.equal(DraftRequestSchema.safeParse({ ...ok, findings: [{ ...ok.findings[0], support: ['DOC_999'] }] }).success, false)
  assert.equal(DraftRequestSchema.safeParse({ ...ok, findings: [{ ...ok.findings[0], conflict: ['LONGRECORDCODE-999'] }] }).success, false)
  assert.equal(DraftRequestSchema.safeParse({ ...ok, findings: [{ ...ok.findings[0], support: ['DOC-001 · Lab report'] }] }).success, true, 'labelled reference accepted')
})

test('every id the app can hold is found as an id-like token in text', () => {
  for (const id of ['DOC-021', 'F-03', 'CL-2025-041', recordId(123456789), findingId(99), jobId(2026, 5)]) {
    assert.deepEqual(idLikeTokens(`See ${id}.`), [id], id)
  }
})

test('near-format codes are found as id-like tokens', () => {
  for (const [text, token] of [['See DOC_999.', 'DOC_999'], ['LONGRECORDCODE-999 confirms it.', 'LONGRECORDCODE-999'], ['See DOC 999 here.', 'DOC 999'], ['See DOC999 here.', 'DOC999'], ['see rec-12.', 'REC-12']]) {
    assert.ok(idLikeTokens(text).includes(token), `${text} -> ${JSON.stringify(idLikeTokens(text))}`)
  }
})

test('builders refuse a number their schema would refuse, instead of making a bad id', () => {
  for (const n of [1e15, -1, 1.5, Number.NaN]) {
    assert.throws(() => recordId(n), RangeError, String(n)); assert.throws(() => findingId(n), RangeError, String(n)); assert.throws(() => jobId(2026, n), RangeError, String(n))
  }
  assert.throws(() => jobId(99, 1), RangeError)
  assert.ok(RecordId.safeParse(recordId(999_999_999_999_999)).success)
  assert.ok(JobId.safeParse(nextJobId(['CL-2026-999999999'], 2026)).success, nextJobId(['CL-2026-999999999'], 2026))
})

test('record references: an id, optionally with a label', () => {
  for (const ok of ['DOC-015', 'DOC-015 · Leak report, p. 1']) assert.ok(RecordRef.safeParse(ok).success, ok)
  for (const bad of ['DOC_999', 'LONGRECORDCODE-999', 'DOC-999A · x', 'see DOC-015', '']) assert.equal(RecordRef.safeParse(bad).success, false, bad)
})

test('a long prefix is still an id-like token', () => {
  assert.deepEqual(idLikeTokens('See ABCDEFGHIJKLMNOPQRSTU-999.'), ['ABCDEFGHIJKLMNOPQRSTU-999'])
})

test('plain words and standards names are not id-like tokens', () => {
  assert.deepEqual(idLikeTokens('Ask for the re-entry note under IICRC S500 and AS/NZS 4849.1.'), [])
})
