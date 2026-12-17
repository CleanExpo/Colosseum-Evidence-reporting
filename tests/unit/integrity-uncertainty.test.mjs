// Uncertainty beside every number (UNI-3607). Interval maths is checked against hand-computed values
// (chi-squared and beta quantiles from published tables / SciPy 1.18). Fictional data only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { poissonInterval, concentrationWithInterval, rateRatioWithInterval, countWithInterval, uncertaintyForSamples, formatWithInterval } from '../../lib/integrity/uncertainty.ts'
import { findHits } from '../../lib/wording-guard.mjs'

const close = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} is not close to ${b}`)

function sample(over = {}) {
  return {
    id: 'U-IN', jobRef: 'CL-TEST-U', type: 'air-spore-trap', setting: 'indoor', location: 'Bedroom 1',
    collectedAt: '2026-11-15T09:05:00+10:00', phase: 'after', flowLpm: 15, durationMin: 10, volumeL: 150,
    results: { taxa: [{ name: 'Cladosporium', rawCount: 25 }, { name: 'Penicillium/Aspergillus-like', rawCount: 15 }], analysedFraction: 1 },
    ...over,
  }
}

test('exact Poisson 95% intervals match hand-computed values', () => {
  const expected = { 0: [0, 3.6889], 1: [0.0253, 5.5716], 10: [4.7954, 18.3904], 40: [28.5766, 54.4686], 100: [81.364, 121.6268] }
  for (const [n, [lo, hi]] of Object.entries(expected)) {
    const iv = poissonInterval(Number(n))
    close(iv.lower, lo)
    close(iv.upper, hi)
  }
})

test('a spore-trap concentration carries the count interval divided by the exposure', () => {
  const r = concentrationWithInterval(sample())
  // 40 spores over the whole trace of 150 L (0.15 m3): 266.7 per m3, interval 28.5766/0.15 to 54.4686/0.15.
  close(r.value, 266.7)
  close(r.interval95.lower, 190.5)
  close(r.interval95.upper, 363.1)
  assert.match(r.note, /counting uncertainty only/)
  // A quarter of the trace read: four times the concentration and the interval.
  const q = concentrationWithInterval(sample({ results: { taxa: [{ name: 'A', rawCount: 40 }], analysedFraction: 0.25 } }))
  close(q.value, 1067)
  close(q.interval95.upper, 1452)
})

test('a concentration is not calculated when the share read, the volume or a raw count is missing, and says which', () => {
  const noFraction = concentrationWithInterval(sample({ results: { taxa: [{ name: 'A', rawCount: 40 }] } }))
  assert.equal(noFraction.value, null)
  assert.equal(noFraction.interval95, null)
  assert.match(noFraction.note, /share of the trace the lab read is not recorded/)
  const noVolume = concentrationWithInterval(sample({ volumeL: undefined }))
  assert.match(noVolume.note, /volume is not recorded/)
  const noRaw = concentrationWithInterval(sample({ results: { taxa: [{ name: 'A', concentration: 500 }], analysedFraction: 1 } }))
  assert.equal(noRaw.value, null)
  assert.match(noRaw.note, /raw count/)
  const tape = concentrationWithInterval(sample({ type: 'tape-lift' }))
  assert.match(tape.note, /not an air sample/)
})

test('a culturable impaction sample counts the whole plate, and says positive-hole correction is not applied', () => {
  const r = concentrationWithInterval(sample({ type: 'air-culturable-impaction', volumeL: 100, results: { taxa: [{ name: 'Penicillium', rawCount: 10 }] } }))
  close(r.value, 100)
  close(r.interval95.lower, 47.954)
  assert.match(r.note, /Positive-hole correction is not applied/)
})

test('the indoor/outdoor rate ratio has an exact interval that matches hand-computed values', () => {
  const indoor = sample({ results: { taxa: [{ name: 'A', rawCount: 40 }], analysedFraction: 1 } })
  const out = sample({ id: 'U-OUT', setting: 'outdoor', location: 'Outdoor', results: { taxa: [{ name: 'A', rawCount: 20 }], analysedFraction: 1 } })
  const r = rateRatioWithInterval(indoor, out)
  close(r.value, 2)
  close(r.interval95.lower, 1.1419)
  close(r.interval95.upper, 3.6111)
  // Outdoor: half its trace read, so its exposure halves and the ratio becomes 1.
  const half = rateRatioWithInterval(indoor, { ...out, results: { taxa: [{ name: 'A', rawCount: 20 }], analysedFraction: 0.5 } })
  close(half.value, 1)
  close(half.interval95.lower, 0.571)
  close(half.interval95.upper, 1.8055)
  // Outdoor count of zero: no single value, a lower bound, and no finite upper bound.
  const zero = rateRatioWithInterval(sample({ results: { taxa: [{ name: 'A', rawCount: 5 }], analysedFraction: 1 } }), { ...out, results: { taxa: [{ name: 'A', rawCount: 0 }], analysedFraction: 1 } })
  assert.equal(zero.value, null)
  close(zero.interval95.lower, 0.9164)
  assert.equal(zero.interval95.upper, null)
  assert.match(zero.note, /no upper bound/)
})

test('no ratio is calculated across methods or days, and the note says why', () => {
  const indoor = sample()
  const otherDay = rateRatioWithInterval(indoor, sample({ id: 'O', setting: 'outdoor', collectedAt: '2026-11-16T09:00:00+10:00' }))
  assert.equal(otherDay.interval95, null)
  assert.match(otherDay.note, /different days/)
  const otherMethod = rateRatioWithInterval(indoor, sample({ id: 'O', setting: 'outdoor', type: 'air-culturable-impaction' }))
  assert.match(otherMethod.note, /different methods/)
})

test('display rule: no number is ever shown without its interval or a reason', () => {
  const samples = [
    sample(),
    sample({ id: 'U-OUT', setting: 'outdoor', location: 'Outdoor' }),
    sample({ id: 'U-NOFRAC', results: { taxa: [{ name: 'A', rawCount: 9 }] } }),
    sample({ id: 'U-TAPE', type: 'tape-lift', results: { taxa: [{ name: 'A' }] } }),
  ]
  const all = uncertaintyForSamples(samples)
  assert.ok(all.length >= 7)
  for (const r of all) {
    assert.ok(r.interval95 != null || (r.value == null && r.note), `${r.kind} ${r.sampleId} has neither an interval nor a reason`)
    if (r.value != null) assert.ok(r.interval95, `${r.kind} ${r.sampleId} shows a value with no interval`)
    const shown = formatWithInterval(r)
    assert.ok(/95% range/.test(shown) || /^Not calculated/.test(shown), shown)
    assert.equal(findHits(shown).length, 0, shown)
    if (r.note) assert.equal(findHits(r.note).length, 0, r.note)
  }
  assert.equal(formatWithInterval(countWithInterval(sample())), '40 raw count (95% range 28.58 to 54.47)')
})
