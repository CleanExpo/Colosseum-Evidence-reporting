// Open evidence export (UNI-3607): facts, provenance and known unknowns that any model can read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildOpenExport, toCsv, EXPORT_NOTICE, EXPORT_SCHEMA_VERSION } from '../../lib/integrity/export.ts'
import { indoorOutdoorRatio, spearmanRankOrder, countUncertainty } from '../../lib/integrity/stats.ts'
import { KNOWN_KNOWNS_VERSION } from '../../lib/integrity/known-knowns.ts'
import { findHits } from '../../lib/wording-guard.mjs'

// Fictional job and samples only.
const job = { ref: 'CL-TEST-002', incidentDate: '2026-11-08', remediationStart: '2026-11-12T08:00:00+10:00', worksCompleteAt: '2026-11-14T17:00:00+10:00', address: '1 Fictional St', client: 'Fictional Client' }
const base = {
  jobRef: 'CL-TEST-002', type: 'air-spore-trap', collectedAt: '2026-11-15T09:00:00+10:00', phase: 'after', flowLpm: 15, durationMin: 10, volumeL: 150,
  flowCheck: { pre: 15, post: 15 }, conditions: { hvacOperating: false, doorsWindows: 'closed', activityNearSampler: 'none', airFiltrationRunning: false, temperatureC: 21 },
  chainOfCustody: { collector: 'Fictional Tech', relinquishedAt: '2026-11-15T12:00:00+10:00', receivedByLab: 'Fictional Lab', receivedAt: '2026-11-15T14:00:00+10:00' },
  lab: { name: 'Fictional Lab', methodAccredited: 'yes' },
}
const indoor = { ...base, id: 'S-IN', setting: 'indoor', location: 'Bedroom', results: { taxa: [{ name: 'A', rawCount: 30 }, { name: 'B', rawCount: 20 }, { name: 'C', rawCount: 10 }] } }
const outdoorS = { ...base, id: 'S-OUT', setting: 'outdoor', location: 'Outdoor', results: { taxa: [{ name: 'A', rawCount: 60 }, { name: 'B', rawCount: 40 }, { name: 'C', rawCount: 20 }] } }
const opts = { generatedAt: '2026-12-17T12:00:00Z' }

test('indoor/outdoor ratio, rank order and counting uncertainty are descriptive numbers with their inputs', () => {
  const r = indoorOutdoorRatio(indoor, outdoorS)
  assert.equal(r.value, 0.5)
  assert.deepEqual(r.inputs, { indoorTotalRaw: 60, outdoorTotalRaw: 120, sameMethod: true, sameDay: true })
  const s = spearmanRankOrder(indoor, outdoorS)
  assert.equal(s.value, 1)
  assert.equal(s.sharedTaxa, 3)
  const rev = { ...outdoorS, results: { taxa: [{ name: 'A', rawCount: 10 }, { name: 'B', rawCount: 20 }, { name: 'C', rawCount: 30 }] } }
  assert.equal(spearmanRankOrder(indoor, rev).value, -1)
  // Fewer than three shared taxa: not computed, and says why.
  const few = spearmanRankOrder(indoor, { ...outdoorS, results: { taxa: [{ name: 'A', rawCount: 5 }] } })
  assert.equal(few.value, null)
  assert.ok(few.note)
  assert.equal(Math.round(countUncertainty(4) * 100), 50)
  assert.equal(Math.round(countUncertainty(100) * 100), 10)
})

test('the export carries facts, provenance, known unknowns, statistics and the library version, and no verdict field', () => {
  const ex = buildOpenExport(job, [indoor, outdoorS], opts)
  assert.equal(ex.schemaVersion, EXPORT_SCHEMA_VERSION)
  assert.equal(ex.knownKnownsVersion, KNOWN_KNOWNS_VERSION)
  assert.equal(ex.notice, EXPORT_NOTICE)
  assert.equal(findHits(EXPORT_NOTICE).length, 0)
  assert.equal(ex.samples.length, 2)
  assert.ok(Array.isArray(ex.knownUnknowns))
  assert.ok(ex.statistics.some(s => s.kind === 'indoor-outdoor-ratio'))
  assert.ok(ex.knownKnowns.length > 0)
  assert.doesNotMatch(JSON.stringify(ex), /"(verdict|pass|fail|outcome|cleared|safe|status)"\s*:/i)
})

test('identifying job details are left out unless asked for', () => {
  const ex = buildOpenExport(job, [indoor, outdoorS], opts)
  assert.equal(ex.job.address, undefined)
  assert.equal(ex.job.client, undefined)
  assert.equal(buildOpenExport(job, [indoor, outdoorS], { ...opts, includeIdentifyingDetails: true }).job.address, '1 Fictional St')
})

test('the same inputs always give the same export, whatever order the samples arrive in', () => {
  assert.equal(JSON.stringify(buildOpenExport(job, [indoor, outdoorS], opts)), JSON.stringify(buildOpenExport(job, [outdoorS, indoor], opts)))
})

test('the CSV has one row per known unknown with a header, and quotes commas', () => {
  const ex = buildOpenExport(job, [{ ...indoor, location: 'Bedroom, north', flowCheck: undefined }], opts)
  const lines = toCsv(ex).trim().split('\n')
  assert.equal(lines[0], 'jobRef,sampleId,location,code,kind,field,fact,knownKnownId')
  assert.equal(lines.length, 1 + ex.knownUnknowns.length)
  assert.ok(lines.some(l => l.includes('"Bedroom, north"')))
})

test('the published JSON schema lists every top-level export field and allows no extra ones', () => {
  const schema = JSON.parse(readFileSync(fileURLToPath(new URL('../../docs/open-evidence-export.schema.json', import.meta.url)), 'utf8'))
  const ex = buildOpenExport(job, [indoor, outdoorS], opts)
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(Object.keys(ex).sort(), Object.keys(schema.properties).sort())
  for (const k of schema.required) assert.ok(k in ex, k)
})

test('the export carries the timeline and every number with its interval or a reason (schema 0.2.0)', () => {
  assert.equal(EXPORT_SCHEMA_VERSION, '0.2.0')
  const withFraction = (s) => ({ ...s, results: { ...s.results, analysedFraction: 1 } })
  const ex = buildOpenExport({ ...job, notificationDate: '2026-11-09' }, [withFraction(indoor), withFraction(outdoorS)], { ...opts, otherRecords: [{ id: 'P-1', kind: 'photo', label: 'Fictional photo', at: '2026-11-13T10:00:00+10:00' }] })
  assert.equal(ex.job.notificationDate, '2026-11-09')
  assert.deepEqual(ex.chronology.entries.map(e => e.recordId).sort(), ['P-1', 'S-IN', 'S-OUT'])
  assert.equal(ex.chronology.entries.find(e => e.recordId === 'P-1').class, 'during-works')
  assert.ok(ex.uncertainty.some(u => u.kind === 'indoor-outdoor-rate-ratio' && u.value === 0.5))
  for (const u of ex.uncertainty) assert.ok(u.interval95 != null || u.note, `${u.kind} ${u.sampleId}`)
})
