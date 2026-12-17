// Event chronology (UNI-3607). Places records against the job's dates and lists sequence problems,
// with no causation verdicts. Fictional data only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildChronology, renderChronology, samplesToRecords, CHRONOLOGY_NOTICE } from '../../lib/integrity/chronology.ts'
import { knownKnown } from '../../lib/integrity/known-knowns.ts'
import { findHits } from '../../lib/wording-guard.mjs'

const job = { ref: 'CL-TEST-C', incidentDate: '2026-11-08', notificationDate: '2026-11-09', remediationStart: '2026-11-12T08:00:00+10:00', worksCompleteAt: '2026-11-14T17:00:00+10:00' }
const rec = (id, kind, at, extra = {}) => ({ id, kind, label: `Fictional ${kind} ${id}`, at, ...extra })
const records = [
  rec('S-PRE', 'sample', '2026-11-01T10:00:00+10:00', { statedPhase: 'before' }),
  rec('S-BASE', 'sample', '2026-11-10T09:00:00+10:00', { statedPhase: 'before' }),
  rec('P-1', 'photo', '2026-11-13T10:00:00+10:00'),
  rec('S-AFTER', 'sample', '2026-11-13T15:00:00+10:00', { statedPhase: 'after' }),
  rec('S-POST', 'sample', '2026-11-15T09:00:00+10:00', { statedPhase: 'after' }),
  rec('D-1', 'document', undefined),
  rec('W-1', 'work', '2026-11-12'),
]
const byId = t => Object.fromEntries(t.entries.map(e => [e.recordId, e]))
const codes = t => t.knownUnknowns.map(k => `${k.code}:${k.recordId}`)

test('every record is placed in one class against the job dates', () => {
  const t = buildChronology(job, records)
  const e = byId(t)
  assert.equal(e['S-PRE'].class, 'pre-incident')
  assert.equal(e['S-BASE'].class, 'post-incident-pre-works')
  assert.equal(e['P-1'].class, 'during-works')
  assert.equal(e['S-AFTER'].class, 'during-works')
  assert.equal(e['S-POST'].class, 'post-works')
  assert.equal(e['D-1'].class, 'undated')
  assert.equal(e['W-1'].class, 'cannot-place')
  assert.match(e['W-1'].reason, /no time/)
  assert.deepEqual(t.counts, { 'pre-incident': 1, 'post-incident-pre-works': 1, 'during-works': 2, 'post-works': 1, 'cannot-place': 1, undated: 1 })
  // Dated entries in time order, then the ones that cannot be placed, then undated.
  assert.deepEqual(t.entries.map(x => x.recordId), ['S-PRE', 'S-BASE', 'P-1', 'S-AFTER', 'S-POST', 'W-1', 'D-1'])
})

test('sequence problems become known unknowns, each resting on a known known', () => {
  const t = buildChronology(job, records)
  const c = codes(t)
  assert.ok(c.includes('EVIDENCE_BEFORE_INCIDENT:S-PRE'))
  assert.ok(c.includes('AFTER_WORKS_SAMPLE_BEFORE_WORKS_FINISHED:S-AFTER'))
  assert.ok(!c.includes('AFTER_WORKS_SAMPLE_BEFORE_WORKS_FINISHED:S-POST'))
  assert.ok(c.includes('RECORD_UNDATED:D-1'))
  assert.ok(c.includes('RECORD_CANNOT_BE_PLACED:W-1'))
  assert.ok(!c.some(x => x.startsWith('NO_SAMPLE_BEFORE_WORKS')))
  for (const k of t.knownUnknowns) assert.ok(knownKnown(k.knownKnownId))
  assert.match(t.knownUnknowns.find(k => k.code === 'EVIDENCE_BEFORE_INCIDENT').fact, /may relate to an earlier event/)
})

test('a record is placed by the day as written, so a time-zone offset never moves it across the incident date', () => {
  // 23:30 on 7 November at -10:00 is 8 November in UTC, but the record says 7 November.
  const t = buildChronology(job, [rec('S-TZ', 'sample', '2026-11-07T23:30:00-10:00')])
  assert.equal(t.entries[0].class, 'pre-incident')
})

test('no sample from before work started is reported as a missing baseline', () => {
  const t = buildChronology(job, [rec('S-1', 'sample', '2026-11-15T09:00:00+10:00', { statedPhase: 'after' })])
  assert.ok(codes(t).includes('NO_SAMPLE_BEFORE_WORKS:job'))
})

test('missing and out-of-order job dates are stated, and an "after" sample cannot be checked without a completion date', () => {
  const t = buildChronology({ ref: 'CL-TEST-C2', incidentDate: '2026-11-08', remediationStart: '2026-11-12T08:00:00+10:00' }, [rec('S-1', 'sample', '2026-11-15T09:00:00+10:00', { statedPhase: 'after' })])
  assert.ok(codes(t).includes('JOB_DATE_NOT_RECORDED:job'))
  assert.ok(codes(t).includes('AFTER_WORKS_SAMPLE_WORKS_END_NOT_RECORDED:S-1'))
  assert.equal(t.entries[0].class, 'cannot-place')
  const bad = buildChronology({ ref: 'X', incidentDate: '2026-11-08', notificationDate: '2026-11-01', remediationStart: '2026-11-05T08:00:00+10:00', worksCompleteAt: '2026-11-04T08:00:00+10:00' }, [])
  assert.equal(bad.knownUnknowns.filter(k => k.code === 'JOB_DATES_OUT_OF_ORDER').length, 3)
})

test('the same records in any order give the same timeline', () => {
  assert.equal(JSON.stringify(buildChronology(job, records)), JSON.stringify(buildChronology(job, [...records].reverse())))
})

test('the rendering states order and facts only, and passes the wording guard', () => {
  const text = renderChronology(buildChronology(job, records))
  assert.ok(text.startsWith(CHRONOLOGY_NOTICE))
  assert.equal(findHits(text).length, 0, findHits(text).join(' | '))
  assert.doesNotMatch(text.slice(CHRONOLOGY_NOTICE.length), /\b(caused|cause of|due to|because of the|resulted from|new mould|old mould)\b/i)
})

test('samples convert to timeline records with their stated phase', () => {
  const r = samplesToRecords([{ id: 'S', jobRef: 'X', type: 'tape-lift', setting: 'indoor', location: 'Wall', collectedAt: '2026-11-10T09:00:00+10:00', phase: 'before' }])
  assert.deepEqual(r, [{ id: 'S', kind: 'sample', label: 'indoor tape-lift sample, Wall', at: '2026-11-10T09:00:00+10:00', statedPhase: 'before' }])
})
