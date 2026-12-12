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
  const first = splitUploads(pending, new Set(['CL-2026-001']), emptyRenames())
  assert.deepEqual(first.ready.map(u => [u.id, u.jobRef]), [['DOC-011', 'CL-2026-001']])
  assert.deepEqual(first.waiting.map(u => u.id), ['DOC-010'])
  const r = addRenames(emptyRenames(), { 'CL-2026-004': 'CL-2026-005' }, {})
  const later = splitUploads(first.waiting, new Set(['CL-2026-001', 'CL-2026-005']), r)
  assert.deepEqual(later.ready.map(u => [u.id, u.jobRef]), [['DOC-010', 'CL-2026-005']])
  assert.equal(later.waiting.length, 0)
})
