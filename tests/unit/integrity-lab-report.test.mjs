// Lab report reader (UNI-3607). Turns a lab certificate's text into sample fields. Every value carries
// the line it was read from and a confidence; a value that cannot be quoted from the text is never kept.
// Fictional laboratories and fictional data only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readLabReport, applyAiReader, toSamples } from '../../lib/integrity/lab-report.ts'
import { runChecks } from '../../lib/integrity/checks.ts'

const SPORE_TABLE = `FICTIONAL AEROBIOLOGY LABORATORY PTY LTD
NATA Accreditation No. 99999
Analysis method: Direct microscopic examination (spore trap)
Job: CL-TEST-002
Date received: 2026-11-16 10:30
Sample ID | Location | Volume (L) | Taxon | Raw count | Count/m3
ST-01 | Bedroom 1 | 75 | Cladosporium | 23 | 307
ST-01 | Bedroom 1 | 75 | Penicillium/Aspergillus-like | 61 | 813
ST-02 | Outdoor front | 75 | Cladosporium | 88 | 1173
ST-02 | Outdoor front | 75 | Basidiospores | 14 | 187
`

const SPORE_BLOCKS = `Fictional Indoor Air Lab
Accreditation: NATA 88888
Method: spore trap, direct microscopy

Sample: AB-7
Location: Hallway
Collected: 2026-11-15 09:10
Volume: 150 L
Cladosporium   40   267
Chaetomium     3    20

Sample: AB-8
Location: Outdoor rear yard
Volume: 150 L
Cladosporium   120  800
`

const TAPE_LIFT = `Fictional Microscopy Services
Tape lift analysis report
Lab sample no. TL-11 | Location: Kitchen wall behind fridge | Result: Penicillium/Aspergillus-like, heavy
Lab sample no. TL-12 | Location: Bathroom ceiling | Result: No fungal structures observed
`

const CULTURE = `Fictional Culture Lab
Culturable air sample (impaction), method: MEA culture
Sample ST-C1   Location: Lounge   Volume 75 L   Total CFU/m3: 240
Sample ST-C2   Location: Outdoor  Volume 75 L   Total CFU/m3: 410
`

test('reads a spore-trap results table into samples, each value with its source line', () => {
  const r = readLabReport(SPORE_TABLE)
  const ids = r.samples.map(s => s.id.value)
  assert.deepEqual(ids, ['ST-01', 'ST-02'])
  const s1 = r.samples[0]
  assert.equal(s1.location.value, 'Bedroom 1')
  assert.equal(s1.volumeL.value, 75)
  assert.ok(s1.volumeL.sourceLine.includes('ST-01'))
  assert.equal(s1.taxa.length, 2)
  assert.equal(s1.taxa[1].rawCount.value, 61)
  assert.equal(r.lab.accreditationNumber.value, '99999')
  for (const f of [s1.id, s1.location, s1.volumeL]) assert.ok(f.confidence > 0 && f.confidence <= 1)
})

test('reads a block layout and leaves an unread collection time missing, never invented', () => {
  const r = readLabReport(SPORE_BLOCKS)
  assert.deepEqual(r.samples.map(s => s.id.value), ['AB-7', 'AB-8'])
  assert.equal(r.samples[0].collectedAt.value, '2026-11-15 09:10')
  assert.equal(r.samples[1].collectedAt, undefined)
  assert.equal(r.samples[0].taxa.length, 2)
  assert.equal(r.samples[1].taxa[0].rawCount.value, 120)
})

test('reads tape-lift results as text findings without making up counts', () => {
  const r = readLabReport(TAPE_LIFT)
  assert.equal(r.samples.length, 2)
  assert.equal(r.samples[0].type.value, 'tape-lift')
  assert.equal(r.samples[0].resultText.value, 'Penicillium/Aspergillus-like, heavy')
  assert.equal(r.samples[0].taxa.length, 0)
})

test('reads culturable air samples and their totals', () => {
  const r = readLabReport(CULTURE)
  assert.equal(r.samples.length, 2)
  assert.equal(r.samples[0].type.value, 'air-culturable-impaction')
  assert.equal(r.samples[0].totalConcentration.value, 240)
})

test('every value read can be found word for word in its source line, and every source line is in the text', () => {
  for (const text of [SPORE_TABLE, SPORE_BLOCKS, TAPE_LIFT, CULTURE]) {
    const r = readLabReport(text)
    for (const s of r.samples) {
      for (const f of Object.values(s).flatMap(v => Array.isArray(v) ? v.flatMap(t => Object.values(t)) : [v])) {
        if (!f || typeof f !== 'object' || !('sourceLine' in f)) continue
        assert.ok(text.includes(f.sourceLine), `source line not in text: ${f.sourceLine}`)
        assert.ok(f.sourceLine.includes(String(f.quoted)), `value ${f.quoted} not in its line`)
      }
    }
  }
})

test('samples built from a report leave unread fields empty, so the checks list them as known unknowns', () => {
  const r = readLabReport(SPORE_BLOCKS)
  const job = { ref: 'CL-TEST-002', incidentDate: '2026-11-08' }
  const samples = toSamples(r, { jobRef: job.ref })
  const ab8 = samples.find(s => s.id === 'AB-8')
  assert.equal(ab8.collectedAt, '')
  assert.equal(ab8.flowLpm, undefined)
  const codes = runChecks(job, samples).filter(k => k.sampleId === 'AB-7').map(k => k.code)
  assert.ok(codes.includes('VOLUME_CANNOT_BE_VERIFIED'))
  assert.ok(codes.includes('CHAIN_OF_CUSTODY_GAP'))
})

test('the AI reader path is off by default and drops any value it cannot quote from the text', async () => {
  const r = readLabReport(SPORE_BLOCKS)
  assert.equal(r.aiUsed, false)
  const fakeAi = {
    async suggest() {
      return [
        { sampleId: 'AB-8', field: 'collectedAt', value: '2026-11-15 09:40', sourceLine: 'Collected: 2026-11-15 09:40' }, // not in the text
        { sampleId: 'AB-8', field: 'flowLpm', value: 15, sourceLine: 'Volume: 150 L' }, // line exists, value not in it
        { sampleId: 'AB-7', field: 'device', value: 'spore trap', sourceLine: 'Method: spore trap, direct microscopy' }, // quotable
      ]
    },
  }
  const merged = await applyAiReader(SPORE_BLOCKS, r, fakeAi)
  assert.equal(merged.aiUsed, true)
  const ab8 = merged.samples.find(s => s.id.value === 'AB-8')
  assert.equal(ab8.collectedAt, undefined)
  assert.equal(ab8.flowLpm, undefined)
  const ab7 = merged.samples.find(s => s.id.value === 'AB-7')
  assert.equal(ab7.device.value, 'spore trap')
  assert.ok(ab7.device.confidence < 0.9, 'AI-read values carry a lower confidence than labelled reads')
  assert.equal(merged.dropped.length, 2)
})

test('a sample whose type is not stated anywhere in the report is not turned into an engine sample', () => {
  const text = `Fictional Results Lab\n\nSample: X-1\nLocation: Study\nVolume: 75 L\nCladosporium   12   160\n`
  const r = readLabReport(text)
  assert.equal(r.samples.length, 1)
  assert.equal(r.samples[0].type, undefined)
  assert.deepEqual(toSamples(r, { jobRef: 'CL-TEST-004' }), [])
})
