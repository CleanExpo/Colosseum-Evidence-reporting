// UNI-3904 review round (Codex, 4d119cc): two design gaps behind three P1 findings.
// 1. Two saves from one tab could overlap, so a 409 judged "saved" from an out-of-date list.
// 2. An edit window opened before a 409 kept the old number, so its save matched nothing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { serialFlusher, addRenames, resolveId, originOf, emptyRenames } from '../../lib/save-guard.ts'
import { renumberTakenWithMap } from '../../lib/renumber.ts'

const tick = () => new Promise(r => setTimeout(r, 0))

test('a second save waits for the first one to finish', async () => {
  const log = []
  let release
  const gate = new Promise(r => { release = r })
  let calls = 0
  const kick = serialFlusher(async () => {
    const n = ++calls
    log.push(`start ${n}`)
    if (n === 1) await gate
    log.push(`end ${n}`)
  })
  void kick()
  void kick()
  await tick()
  assert.deepEqual(log, ['start 1'], 'the second save must not start while the first is in flight')
  release()
  await tick(); await tick()
  assert.deepEqual(log, ['start 1', 'end 1', 'start 2', 'end 2'])
})

test('many saves during one in-flight save collapse into one follow-up save', async () => {
  let release
  const gate = new Promise(r => { release = r })
  let calls = 0
  const kick = serialFlusher(async () => { calls++; if (calls === 1) await gate })
  void kick(); void kick(); void kick(); void kick()
  release()
  await tick(); await tick()
  assert.equal(calls, 2)
})

test('a failed save does not block the next save', async () => {
  let calls = 0
  const kick = serialFlusher(async () => { calls++; if (calls === 1) throw new Error('network') })
  await kick().catch(() => {})
  await kick()
  assert.equal(calls, 2)
})

test('an edit window holding an old job number resolves to the new number', () => {
  let r = emptyRenames()
  r = addRenames(r, { 'CL-2026-004': 'CL-2026-005' }, {})
  assert.equal(resolveId(r.jobs, 'CL-2026-004'), 'CL-2026-005')
  assert.equal(resolveId(r.jobs, 'CL-2026-001'), 'CL-2026-001')
})

test('two renumberings in a row still resolve the first number to the last', () => {
  let r = emptyRenames()
  r = addRenames(r, {}, { 'F-07': 'F-08' })
  r = addRenames(r, {}, { 'F-08': 'F-09' })
  assert.equal(resolveId(r.findings, 'F-07'), 'F-09')
  assert.equal(resolveId(r.findings, 'F-08'), 'F-09')
  assert.equal(originOf(r.findings, 'F-09'), 'F-07', 'a screen keyed by the first number must not reset')
})

test('renumbering reports which numbers changed', () => {
  const s = { jobs: [{ id: 'CL-2026-004' }], records: [], findings: [{ id: 'F-07', jobId: 'CL-2026-004' }], selectedJobId: 'CL-2026-004', reviewed: {}, requested: [] }
  const out = renumberTakenWithMap(s, { jobs: new Set(), findings: new Set() }, { jobs: ['CL-2026-004'], findings: ['F-07'] })
  assert.deepEqual(out.jobs, { 'CL-2026-004': 'CL-2026-005' })
  assert.deepEqual(out.findings, { 'F-07': 'F-08' })
  assert.equal(out.store.findings[0].jobId, 'CL-2026-005')
})

// Verdict round (Codex, 74a2055): a request other than the save named a job the server had not confirmed for this
// tab, so an upload could land on another tab's job with the same number. Upload, export and AI draft now ask first.
import { confirmedRef, splitUploads } from '../../lib/save-guard.ts'

test('a job this tab has not saved yet has no confirmed number', () => {
  const r = emptyRenames()
  assert.equal(confirmedRef(new Set(['CL-2026-001']), r, 'CL-2026-004'), null)
  assert.equal(confirmedRef(new Set(['CL-2026-001']), r, 'CL-2026-001'), 'CL-2026-001')
})

test('a renumbered job is confirmed under its new number only', () => {
  const r = addRenames(emptyRenames(), { 'CL-2026-004': 'CL-2026-005' }, {})
  assert.equal(confirmedRef(new Set(['CL-2026-004']), r, 'CL-2026-004'), null, 'the old number belongs to the other tab now')
  assert.equal(confirmedRef(new Set(['CL-2026-005']), r, 'CL-2026-004'), 'CL-2026-005')
})

test('an upload waits until its job is confirmed, then goes to the renumbered job', () => {
  const pending = [{ id: 'DOC-010', jobId: 'CL-2026-004' }, { id: 'DOC-011', jobId: 'CL-2026-001' }]
  const keys = new Map([['DOC-010', 'k10'], ['DOC-011', 'k11']])
  const first = splitUploads(pending, { jobs: new Set(['CL-2026-001']), records: new Set(['DOC-010', 'DOC-011']), keys }, emptyRenames())
  assert.deepEqual(first.ready.map(u => [u.id, u.jobRef]), [['DOC-011', 'CL-2026-001']])
  assert.deepEqual(first.waiting.map(u => u.id), ['DOC-010'])
  const r = addRenames(emptyRenames(), { 'CL-2026-004': 'CL-2026-005' }, {})
  const later = splitUploads(first.waiting, { jobs: new Set(['CL-2026-001', 'CL-2026-005']), records: new Set(['DOC-010', 'DOC-011']), keys }, r)
  assert.deepEqual(later.ready.map(u => [u.id, u.jobRef]), [['DOC-010', 'CL-2026-005']])
  assert.equal(later.waiting.length, 0)
})

// Verdict round 2 (Codex, 7877612): records had no create-only rule, so a second tab's new record could take over a
// record another tab saved. Records now renumber on 409 like jobs and findings, and uploads wait for their record.
import { confirmedRecord } from '../../lib/save-guard.ts'

test('a taken new record is renumbered above every held number, and findings that cite it follow', () => {
  const s = { jobs: [{ id: 'CL-2026-001' }], selectedJobId: 'CL-2026-001', reviewed: {}, requested: [],
    records: [{ id: 'DOC-010', jobId: 'CL-2026-001' }, { id: 'DOC-011', jobId: 'CL-2026-001' }],
    findings: [{ id: 'F-01', jobId: 'CL-2026-001', support: ['DOC-010 · page 2', 'DOC-011'], conflict: ['DOC-010'] }] }
  const saved = { jobs: new Set(['CL-2026-001']), findings: new Set(['F-01']), records: new Set(['DOC-011']) }
  const out = renumberTakenWithMap(s, saved, { jobs: ['CL-2026-001'], findings: ['F-01'], records: ['DOC-010', 'DOC-011', 'DOC-015'] })
  assert.deepEqual(out.records, { 'DOC-010': 'DOC-016' })
  assert.deepEqual(out.store.records.map(r => r.id), ['DOC-016', 'DOC-011'], 'a record this tab saved keeps its number')
  assert.deepEqual(out.store.findings[0].support, ['DOC-016 · page 2', 'DOC-011'])
  assert.deepEqual(out.store.findings[0].conflict, ['DOC-016'])
})

test('a held list without records leaves records alone (older server answer)', () => {
  const s = { jobs: [], selectedJobId: '', reviewed: {}, requested: [], records: [{ id: 'DOC-010', jobId: 'CL-2026-001' }], findings: [] }
  const out = renumberTakenWithMap(s, { jobs: new Set(), findings: new Set(), records: new Set() }, { jobs: [], findings: [] })
  assert.equal(out.store, s)
  assert.deepEqual(out.records, {})
})

test('record renames chain and resolve like job renames', () => {
  let r = addRenames(emptyRenames(), {}, {}, { 'DOC-010': 'DOC-016' })
  r = addRenames(r, {}, {}, { 'DOC-016': 'DOC-020' })
  assert.equal(resolveId(r.records, 'DOC-010'), 'DOC-020')
  assert.equal(originOf(r.records, 'DOC-020'), 'DOC-010')
})

test('an upload waits until both its job and its record are confirmed, then sends the renumbered record', () => {
  const pending = [{ id: 'DOC-010', jobId: 'CL-2026-001' }]
  const noRecord = splitUploads(pending, { jobs: new Set(['CL-2026-001']), records: new Set(), keys: new Map() }, emptyRenames())
  assert.equal(noRecord.ready.length, 0, 'job confirmed but record not yet saved: wait')
  const r = addRenames(emptyRenames(), {}, {}, { 'DOC-010': 'DOC-016' })
  assert.equal(splitUploads(pending, { jobs: new Set(['CL-2026-001']), records: new Set(['DOC-010']), keys: new Map([['DOC-010', 'k10']]) }, r).ready.length, 0, 'the old number belongs to the other tab now')
  const ok = splitUploads(pending, { jobs: new Set(['CL-2026-001']), records: new Set(['DOC-016']), keys: new Map([['DOC-016', 'k16']]) }, r)
  assert.deepEqual(ok.ready.map(u => [u.ref, u.jobRef]), [['DOC-016', 'CL-2026-001']])
  assert.equal(confirmedRecord(new Set(['DOC-016']), r, 'DOC-010'), 'DOC-016')
})

// Verdict round 3 (Codex, 8b1e741): a lost upload reply removed the record, and the next save deleted the stored file.
// An upload error never removes a record now. A retry that finds this tab's own record already holding a file
// means the first upload was stored.
import { uploadOutcome } from '../../lib/save-guard.ts'

test('a retry that finds the record already holding a file counts as stored', () => {
  assert.equal(uploadOutcome({ status: 409, code: 'record_has_file' }), 'stored')
})

test('every other upload error leaves the upload unconfirmed, never removed', () => {
  for (const e of [new TypeError('Failed to fetch'), { status: 500 }, { status: 409, code: 'id_taken' }, { status: 422, code: 'bad_type' }, { status: 413 }, undefined])
    assert.equal(uploadOutcome(e), 'unconfirmed', JSON.stringify(e))
})

// Verdict round 4 (Codex, b9757ae): a queued upload kept a record number that a delete then freed for reuse, so a
// retry could attach the old file to a new record. A tab never reuses a record number, and a delete cancels the upload.
import { nextRecordIds, dropUploadsFor } from '../../lib/save-guard.ts'

test('new record numbers continue above every number this tab has used, even after a delete', () => {
  assert.deepEqual(nextRecordIds(12, [{ id: 'DOC-010' }], 2), { ids: ['DOC-013', 'DOC-014'], high: 14 })
  assert.deepEqual(nextRecordIds(20, [{ id: 'DOC-005' }], 1), { ids: ['DOC-021'], high: 21 }, 'DOC-006 to DOC-020 were used and deleted')
  assert.deepEqual(nextRecordIds(0, [{ id: 'DOC-007' }], 1), { ids: ['DOC-008'], high: 8 })
})

test('a 409 renumbers a record above every number this tab has used, not only above what is held', () => {
  const s = { jobs: [], selectedJobId: '', reviewed: {}, requested: [], records: [{ id: 'DOC-010', jobId: 'CL-2026-001' }], findings: [] }
  const out = renumberTakenWithMap(s, { jobs: new Set(), findings: new Set(), records: new Set() }, { jobs: [], findings: [], records: ['DOC-010'] }, { records: 30 })
  assert.deepEqual(out.records, { 'DOC-010': 'DOC-031' })
})

test('deleting a record cancels its queued or failed upload, following renumbers', () => {
  const r = addRenames(emptyRenames(), {}, {}, { 'DOC-010': 'DOC-016' })
  const list = [{ id: 'DOC-010' }, { id: 'DOC-011' }]
  assert.deepEqual(dropUploadsFor(list, r, 'DOC-016').map(u => u.id), ['DOC-011'])
  assert.deepEqual(dropUploadsFor(list, r, 'DOC-011').map(u => u.id), ['DOC-010'])
})

// Verdict round 5 (Codex, 2a20783): an upload carries its record's server-made key, never just the number.
test('an upload waits for its record key, and goes with the key of its own record only', () => {
  const pending = [{ id: 'DOC-020', jobId: 'CL-2026-001' }]
  const base = { jobs: new Set(['CL-2026-001']), records: new Set(['DOC-020']) }
  assert.equal(splitUploads(pending, { ...base, keys: new Map() }, emptyRenames()).ready.length, 0, 'no key from this tab save: wait')
  const ok = splitUploads(pending, { ...base, keys: new Map([['DOC-020', 'key-020'], ['DOC-021', 'key-021']]) }, emptyRenames())
  assert.deepEqual(ok.ready.map(u => [u.ref, u.key]), [['DOC-020', 'key-020']])
})
