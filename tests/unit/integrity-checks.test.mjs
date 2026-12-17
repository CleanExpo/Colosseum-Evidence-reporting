// Evidence integrity checks (UNI-3607). Each check turns a recorded sample into "known unknowns":
// facts about what is missing, unverifiable or not comparable. No check gives a pass or fail.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runChecks, CHECK_CODES } from '../../lib/integrity/checks.ts'
import { KNOWN_KNOWNS } from '../../lib/integrity/known-knowns.ts'
import { findHits } from '../../lib/wording-guard.mjs'

// Fictional job and samples only. No real case data.
const job = { ref: 'CL-TEST-001', incidentDate: '2026-11-08', remediationStart: '2026-11-12T08:00:00+10:00', worksCompleteAt: '2026-11-14T17:00:00+10:00' }

function sample(over = {}) {
  return {
    id: 'S-1', jobRef: 'CL-TEST-001', type: 'air-spore-trap', setting: 'indoor', location: 'Unit 2B living room',
    collectedAt: '2026-11-15T09:05:00+10:00', phase: 'after', device: 'Fictional cassette', flowLpm: 15, durationMin: 10, volumeL: 150,
    flowCheck: { pre: 15, post: 14.9 },
    conditions: { hvacOperating: false, doorsWindows: 'closed', activityNearSampler: 'none', airFiltrationRunning: false, temperatureC: 22 },
    chainOfCustody: { collector: 'Fictional Tech', relinquishedAt: '2026-11-15T12:00:00+10:00', receivedByLab: 'Fictional Lab', receivedAt: '2026-11-15T15:00:00+10:00' },
    lab: { name: 'Fictional Lab', accreditationBody: 'NATA', accreditationNumber: '0000', methodAccredited: 'yes', labSampleId: 'L-1', analysisMethod: 'direct microscopy' },
    results: { taxa: [{ name: 'Cladosporium', rawCount: 40 }, { name: 'Penicillium/Aspergillus-like', rawCount: 20 }, { name: 'Basidiospores', rawCount: 12 }] },
    ...over,
  }
}
const outdoor = (over = {}) => sample({ id: 'S-OUT', setting: 'outdoor', location: 'Outdoor, front of building', ...over })
const codes = (list) => list.map(k => k.code)
const forSample = (list, id) => list.filter(k => k.sampleId === id)

test('a fully recorded indoor sample with a same-day outdoor control and a second sample raises nothing', () => {
  const out = runChecks(job, [sample(), sample({ id: 'S-2' }), outdoor()])
  assert.deepEqual(codes(forSample(out, 'S-1')), [])
})

test('no outdoor control on the same day and method is a known unknown', () => {
  assert.ok(codes(runChecks(job, [sample()])).includes('NO_OUTDOOR_CONTROL'))
  // An outdoor sample on a different day does not count as the control.
  const other = runChecks(job, [sample(), outdoor({ collectedAt: '2026-11-11T09:00:00+10:00', phase: 'before' })])
  assert.ok(codes(forSample(other, 'S-1')).includes('NO_OUTDOOR_CONTROL'))
  // An outdoor sample by a different method does not count either.
  const method = runChecks(job, [sample(), outdoor({ type: 'air-culturable-impaction', durationMin: 5, volumeL: 75, flowLpm: 15 })])
  assert.ok(codes(forSample(method, 'S-1')).includes('NO_OUTDOOR_CONTROL'))
})

test('one sample at a location is flagged as a single sample', () => {
  assert.ok(codes(forSample(runChecks(job, [sample(), outdoor()]), 'S-1')).includes('SINGLE_SAMPLE_AT_LOCATION'))
  assert.ok(!codes(forSample(runChecks(job, [sample(), sample({ id: 'S-1b' }), outdoor()]), 'S-1')).includes('SINGLE_SAMPLE_AT_LOCATION'))
})

test('spore-trap duration outside 5 to 15 minutes is flagged; impaction outside 1 to 10 minutes is flagged', () => {
  assert.ok(codes(forSample(runChecks(job, [sample({ durationMin: 30, volumeL: 450 }), outdoor()]), 'S-1')).includes('DURATION_OUTSIDE_METHOD_RANGE'))
  assert.ok(codes(forSample(runChecks(job, [sample({ type: 'air-culturable-impaction', durationMin: 12, flowLpm: 10, volumeL: 120 })]), 'S-1')).includes('DURATION_OUTSIDE_METHOD_RANGE'))
  assert.ok(!codes(forSample(runChecks(job, [sample({ durationMin: 5, volumeL: 75 }), outdoor()]), 'S-1')).includes('DURATION_OUTSIDE_METHOD_RANGE'))
})

test('a stated volume that does not equal flow times duration is flagged; a missing flow means the volume cannot be verified', () => {
  assert.ok(codes(forSample(runChecks(job, [sample({ volumeL: 300 }), outdoor()]), 'S-1')).includes('VOLUME_DOES_NOT_MATCH_FLOW_AND_TIME'))
  assert.ok(codes(forSample(runChecks(job, [sample({ flowLpm: undefined }), outdoor()]), 'S-1')).includes('VOLUME_CANNOT_BE_VERIFIED'))
  assert.ok(!codes(forSample(runChecks(job, [sample({ volumeL: 152 }), outdoor()]), 'S-1')).includes('VOLUME_DOES_NOT_MATCH_FLOW_AND_TIME'))
})

test('no flow check before and after sampling is flagged', () => {
  assert.ok(codes(forSample(runChecks(job, [sample({ flowCheck: undefined }), outdoor()]), 'S-1')).includes('NO_FLOW_CHECK'))
  assert.ok(codes(forSample(runChecks(job, [sample({ flowCheck: { pre: 15 } }), outdoor()]), 'S-1')).includes('NO_FLOW_CHECK'))
})

test('conditions at sampling time that were not recorded are listed by field', () => {
  const k = forSample(runChecks(job, [sample({ conditions: { temperatureC: 22 } }), outdoor()]), 'S-1').filter(x => x.code === 'CONDITIONS_NOT_RECORDED')
  assert.equal(k.length, 1)
  for (const f of ['hvacOperating', 'doorsWindows', 'activityNearSampler', 'airFiltrationRunning']) assert.ok(k[0].field.includes(f), f)
})

test('activity near the sampler is recorded as a disturbance that affects comparison', () => {
  const out = runChecks(job, [sample({ conditions: { ...sample().conditions, activityNearSampler: 'trades on site' } }), outdoor()])
  assert.ok(codes(forSample(out, 'S-1')).includes('DISTURBANCE_RECORDED'))
})

test('a spore trap below freezing is flagged', () => {
  const cold = { ...sample().conditions, temperatureC: -2 }
  assert.ok(codes(forSample(runChecks(job, [sample({ conditions: cold }), outdoor({ conditions: cold })]), 'S-1')).includes('BELOW_FREEZING_FOR_METHOD'))
})

test('chain-of-custody gaps and out-of-order times are flagged', () => {
  assert.ok(codes(forSample(runChecks(job, [sample({ chainOfCustody: { collector: 'Fictional Tech' } }), outdoor()]), 'S-1')).includes('CHAIN_OF_CUSTODY_GAP'))
  const order = sample({ chainOfCustody: { ...sample().chainOfCustody, receivedAt: '2026-11-15T08:00:00+10:00' } })
  assert.ok(codes(forSample(runChecks(job, [order, outdoor()]), 'S-1')).includes('CHAIN_OF_CUSTODY_GAP'))
})

test('a lab not shown as accredited for the method is a known unknown', () => {
  assert.ok(codes(forSample(runChecks(job, [sample({ lab: { ...sample().lab, methodAccredited: 'unknown' } }), outdoor()]), 'S-1')).includes('METHOD_ACCREDITATION_NOT_SHOWN'))
  assert.ok(codes(forSample(runChecks(job, [sample({ lab: undefined }), outdoor()]), 'S-1')).includes('METHOD_ACCREDITATION_NOT_SHOWN'))
})

test('phase is checked against the job remediation dates, and samples before the incident are flagged', () => {
  assert.ok(codes(forSample(runChecks(job, [sample({ phase: 'unlabelled' }), outdoor({ phase: 'unlabelled' })]), 'S-1')).includes('PHASE_DOES_NOT_MATCH_JOB_DATES'))
  // Labelled "after" but taken before works were recorded complete.
  const early = { collectedAt: '2026-11-13T10:00:00+10:00' }
  assert.ok(codes(forSample(runChecks(job, [sample(early), outdoor(early)]), 'S-1')).includes('PHASE_DOES_NOT_MATCH_JOB_DATES'))
  // Taken before the incident date: may belong to another event.
  const old = { collectedAt: '2026-10-01T10:00:00+10:00', phase: 'before' }
  assert.ok(codes(forSample(runChecks(job, [sample(old), outdoor(old)]), 'S-1')).includes('OUTSIDE_INCIDENT_WINDOW'))
})

test('raw counts above 500 or below 10 are flagged for extrapolation and counting uncertainty', () => {
  assert.ok(codes(forSample(runChecks(job, [sample({ results: { taxa: [{ name: 'Cladosporium', rawCount: 640 }] } }), outdoor()]), 'S-1')).includes('RAW_COUNT_EXTRAPOLATED'))
  const k = forSample(runChecks(job, [sample({ results: { taxa: [{ name: 'Cladosporium', rawCount: 4 }] } }), outdoor()]), 'S-1').find(x => x.code === 'LOW_COUNT_HIGH_UNCERTAINTY')
  assert.ok(k)
  assert.match(k.fact, /50%/)
})

test('before and after samples at one location by different labs are not comparable', () => {
  const day = { collectedAt: '2026-11-11T09:00:00+10:00', phase: 'before' }
  const before = sample({ id: 'S-B', ...day, lab: { ...sample().lab, name: 'Other Fictional Lab' } })
  const out = runChecks(job, [before, outdoor({ id: 'S-OB', ...day }), sample(), outdoor()])
  assert.ok(codes(forSample(out, 'S-1')).includes('PHASES_NOT_COMPARABLE'))
})

test('every known-known has a source, and every known unknown cites a known-known', () => {
  const ids = new Set(KNOWN_KNOWNS.map(k => k.id))
  for (const kk of KNOWN_KNOWNS) assert.ok(kk.source.title && (kk.source.url || kk.source.kind === 'derivation'), `${kk.id} has a source`)
  const everything = runChecks(job, [sample({ phase: 'unlabelled', flowLpm: undefined, flowCheck: undefined, conditions: {}, chainOfCustody: {}, lab: undefined, results: { taxa: [{ name: 'X', rawCount: 3 }] } })])
  assert.ok(everything.length >= 6)
  for (const k of everything) {
    assert.ok(CHECK_CODES.includes(k.code), k.code)
    assert.ok(ids.has(k.knownKnownId), `${k.code} cites ${k.knownKnownId}`)
    assert.ok(['not-recorded', 'cannot-verify', 'not-comparable', 'needs-explanation'].includes(k.kind))
  }
})

test('known-unknown sentences never give a verdict and pass the wording guard', () => {
  const everything = runChecks(job, [
    sample({ phase: 'unlabelled', flowLpm: undefined, flowCheck: undefined, conditions: { activityNearSampler: 'trades', temperatureC: -1 }, chainOfCustody: {}, lab: undefined, results: { taxa: [{ name: 'X', rawCount: 900 }, { name: 'Y', rawCount: 2 }] }, collectedAt: '2026-10-01T10:00:00+10:00' }),
  ])
  assert.ok(everything.length >= 8)
  for (const k of everything) {
    assert.equal(findHits(k.fact).length, 0, k.fact)
    assert.doesNotMatch(k.fact, /\b(pass(es|ed)?|fail(s|ed)?|safe|unsafe|clean|contaminated|healthy)\b/i, k.fact)
  }
})
