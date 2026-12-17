// "Why do these two reports disagree?" (UNI-3607). Lists the factual differences between two sets of
// samples for one job. It never says which report is right. Fictional data only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareReports, renderComparison, COMPARISON_NOTICE } from '../../lib/integrity/compare.ts'
import { findHits } from '../../lib/wording-guard.mjs'

const job = { ref: 'CL-TEST-003', incidentDate: '2026-11-08', remediationStart: '2026-11-12T08:00:00+10:00', worksCompleteAt: '2026-11-14T17:00:00+10:00' }

function sample(over = {}) {
  return {
    id: 'A-1', jobRef: job.ref, type: 'air-spore-trap', setting: 'indoor', location: 'Bedroom 1',
    collectedAt: '2026-11-15T09:05:00+10:00', phase: 'after', flowLpm: 15, durationMin: 10, volumeL: 150,
    flowCheck: { pre: 15, post: 15 },
    conditions: { hvacOperating: false, doorsWindows: 'closed', activityNearSampler: 'none', airFiltrationRunning: false },
    chainOfCustody: { collector: 'Fictional Tech A', relinquishedAt: '2026-11-15T12:00:00+10:00', receivedByLab: 'Fictional Lab A', receivedAt: '2026-11-15T15:00:00+10:00' },
    lab: { name: 'Fictional Lab A', methodAccredited: 'yes', analysisMethod: 'direct microscopy' },
    results: { taxa: [{ name: 'Cladosporium', rawCount: 40 }, { name: 'Penicillium/Aspergillus-like', rawCount: 20 }] },
    ...over,
  }
}

const reportA = { label: 'Consultant A', samples: [sample(), sample({ id: 'A-2', setting: 'outdoor', location: 'Outdoor front' })] }
const reportB = {
  label: 'Consultant B',
  samples: [sample({
    id: 'B-1', type: 'air-culturable-impaction', durationMin: 5, volumeL: 75, collectedAt: '2026-11-13T09:00:00+10:00', phase: 'after',
    lab: { name: 'Fictional Lab B', methodAccredited: 'unknown', analysisMethod: 'culture' },
    results: { taxa: [{ name: 'Penicillium', rawCount: 4 }] },
  })],
}

test('identical reports show no differences', () => {
  const c = compareReports(job, reportA, reportA)
  assert.deepEqual(c.differences, [])
})

test('lists the factual differences by dimension', () => {
  const c = compareReports(job, reportA, reportB)
  const dims = c.differences.map(d => d.dimension)
  for (const d of ['method', 'timing', 'outdoor-control', 'volume', 'laboratory', 'accreditation', 'counting-uncertainty']) {
    assert.ok(dims.includes(d), `missing dimension ${d}`)
  }
  const timing = c.differences.find(d => d.dimension === 'timing')
  assert.match(timing.b, /during/)
})

test('lists locations sampled by only one report', () => {
  const b = { label: 'B', samples: [sample({ id: 'B-9', location: 'Hallway' }), sample({ id: 'B-10', setting: 'outdoor', location: 'Outdoor front' })] }
  const c = compareReports(job, reportA, b)
  const loc = c.differences.find(d => d.dimension === 'locations')
  assert.ok(loc)
  assert.match(loc.a, /Bedroom 1/)
  assert.match(loc.b, /Hallway/)
})

test('carries no verdict, score or winner', () => {
  const c = compareReports(job, reportA, reportB)
  const json = JSON.stringify(c)
  assert.doesNotMatch(json, /"(verdict|winner|score|correct|pass|fail)"/i)
  for (const d of c.differences) assert.deepEqual(Object.keys(d).sort(), ['a', 'b', 'dimension', 'fact', 'knownKnownId'])
})

test('the plain-English rendering states it is neutral and passes the wording guard', () => {
  const text = renderComparison(compareReports(job, reportA, reportB))
  assert.ok(text.startsWith(COMPARISON_NOTICE))
  assert.deepEqual(findHits(text), [])
  assert.match(text, /Consultant A/)
  assert.match(text, /Consultant B/)
})
