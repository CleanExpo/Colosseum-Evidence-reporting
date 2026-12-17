// Synthetic validation (UNI-3607). Fictional sampling scenarios, some with a known manipulation or error
// pattern. The engine must flag each pattern it can see in the record, and stay quiet on clean scenarios.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SCENARIOS, generateScenario, detectionTable } from '../../lib/integrity/synthetic.ts'
import { runChecks } from '../../lib/integrity/checks.ts'

test('clean scenarios raise no known unknowns, across many seeds', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const { job, samples } = generateScenario('clean', seed)
    assert.deepEqual(runChecks(job, samples).map(k => k.code), [], `seed ${seed}`)
  }
})

for (const sc of SCENARIOS.filter(s => s.pattern !== 'clean')) {
  test(`pattern "${sc.pattern}" ${sc.expectFlag ? 'is flagged by ' + sc.expectFlag : 'is not visible in the record (documented limit)'}`, () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { job, samples, targetSampleId } = generateScenario(sc.pattern, seed)
      const codes = runChecks(job, samples).filter(k => k.sampleId === targetSampleId).map(k => k.code)
      if (sc.expectFlag) assert.ok(codes.includes(sc.expectFlag), `seed ${seed}: ${codes.join(',')}`)
      else assert.deepEqual(codes, [], `seed ${seed}: unexpectedly flagged ${codes.join(',')}`)
    }
  })
}

test('the detection table reports each pattern with its rate over 50 seeds', () => {
  const table = detectionTable(50)
  assert.equal(table.length, SCENARIOS.length)
  const clean = table.find(r => r.pattern === 'clean')
  assert.equal(clean.flaggedRate, 0)
  for (const r of table.filter(r => SCENARIOS.find(s => s.pattern === r.pattern).expectFlag)) assert.equal(r.flaggedRate, 1, r.pattern)
})
