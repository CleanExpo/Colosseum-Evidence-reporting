// Evidence factory (UNI-3607), slice 1. Fictional jobs and samples only; no real case data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  ATOMS, SOURCES, FACTS, validateLibrary, assertLibrary, LibraryRuleError, VERDICT_WORDS, runEvidenceFactory, READINGS,
  calibrate, PROMOTION, REVIEW_LINE, scorecard, RATCHET_FLOOR, buildFactoryExport, FACTORY_EXPORT_NOTICE, FACTORY_EXPORT_VERSION,
} from '../../lib/evidence-factory/index.ts'
import { factsIn, isPrimary, atomTexts } from '../../lib/evidence-factory/rules.ts'
import { READING_MEANINGS } from '../../lib/evidence-factory/export.ts'
import { findHits } from '../../lib/wording-guard.mjs'

const PRIMARY = ['government', 'standard', 'peer_reviewed', 'accreditation_body']
const job = { ref: 'CL-TEST-EF1', incidentDate: '2026-11-08', remediationStart: '2026-11-12T08:00:00+10:00', worksCompleteAt: '2026-11-14T17:00:00+10:00', address: '9 Fictional Way', client: 'Fictional Owner' }

function air(over = {}) {
  return {
    id: 'S-1', jobRef: 'CL-TEST-EF1', type: 'air-spore-trap', setting: 'indoor', location: 'Bedroom 1',
    collectedAt: '2026-11-15T09:00:00+10:00', phase: 'after', flowLpm: 15, durationMin: 10, volumeL: 150,
    flowCheck: { pre: 15, post: 14.9 },
    conditions: { hvacOperating: false, doorsWindows: 'closed', activityNearSampler: 'none', airFiltrationRunning: false },
    chainOfCustody: { collector: 'Fictional Tech', relinquishedAt: '2026-11-15T12:00:00+10:00', receivedByLab: 'Fictional Lab', receivedAt: '2026-11-15T15:00:00+10:00' },
    lab: { name: 'Fictional Lab', accreditationBody: 'NATA', methodAccredited: 'yes', analysisMethod: 'direct microscopy' },
    results: { taxa: [{ name: 'Cladosporium', rawCount: 40 }, { name: 'Basidiospores', rawCount: 12 }, { name: 'Ascospores', rawCount: 8 }] },
    ...over,
  }
}
const outdoor = (over = {}) => air({ id: 'S-OUT', setting: 'outdoor', location: 'Outdoor, front yard', ...over })
const moisture = { 'moisture.readingsRecorded': true, 'moisture.parameterKind': 'material', 'moisture.referenceReadingRecorded': true, 'moisture.sourceIdentified': true }
const fullEvidence = (jurisdiction = 'AU', over = {}) => ({ job, jurisdiction, samples: [air(), air({ id: 'S-2' }), outdoor()], extras: { job: moisture }, ...over })
const find = (r, atomId, sampleId) => r.findings.find(f => f.atomId === atomId && (sampleId === undefined || f.sampleId === sampleId))
const allStrings = v => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(allStrings) : v && typeof v === 'object' ? Object.values(v).flatMap(allStrings) : []

// ------------------------------------------------------------------ the primary-source rule, enforced in code
test('every atom cites at least one primary source with a URL or DOI, for every jurisdiction it claims', () => {
  assert.deepEqual(validateLibrary(ATOMS, SOURCES), [])
  for (const a of ATOMS) {
    const cited = a.sources.map(id => SOURCES.find(s => s.id === id))
    assert.ok(cited.every(Boolean), `${a.id} cites an unknown source`)
    const primary = cited.filter(s => PRIMARY.includes(s.tier) && (s.url || s.doi))
    assert.ok(primary.length >= 1, `${a.id} has no primary source with a URL or DOI`)
    for (const j of a.jurisdictions) assert.ok(primary.some(s => s.jurisdictions.includes(j)), `${a.id} has no primary source for ${j}`)
  }
  for (const s of SOURCES) {
    assert.notEqual(s.tier, 'llm'); assert.notEqual(s.tier, 'none')
    assert.match(s.retrieved, /^\d{4}-\d{2}-\d{2}$/)
    if (s.url) assert.match(s.url, /^https:\/\//)
    if (s.tier === 'peer_reviewed') assert.ok(s.doi && s.pmid, `${s.id} needs a DOI and a PubMed id`)
  }
})

test('the rule refuses an LLM source, no source, a source with no URL or DOI, and supporting-only sources', () => {
  const atom = ATOMS[0]
  const llm = { id: 'model-said', title: 'What a model said', publisher: 'a model', tier: 'llm', jurisdictions: ['AU', 'NZ'], retrieved: '2026-12-20', via: 'web-fetch', supports: 'x', url: 'https://example.invalid' }
  const noLink = { ...SOURCES[0], id: 'no-link', url: undefined, doi: undefined }
  const trade = { ...SOURCES[0], id: 'trade', tier: 'professional_body' }
  const derived = { ...SOURCES[0], id: 'derived', tier: 'derivation' }
  const cases = [
    [{ ...atom, sources: ['model-said'] }, [llm], /tier "llm"/],
    [{ ...atom, sources: [] }, [], /cites no source/],
    [{ ...atom, sources: ['no-link'] }, [noLink], /no primary source with a URL or DOI/],
    [{ ...atom, sources: ['trade', 'derived'] }, [trade, derived], /no primary source with a URL or DOI/],
    [{ ...atom, sources: ['nobody'] }, [], /unknown source nobody/],
    [{ ...atom, sources: ['nata-17025'] }, SOURCES, /no primary source speaks for NZ/],
  ]
  for (const [bad, sources, re] of cases) {
    const breaches = validateLibrary([bad], sources)
    assert.ok(breaches.some(b => re.test(b)), `expected ${re} in ${JSON.stringify(breaches)}`)
  }
})

test('the engine refuses to run on a library that breaks the rule', () => {
  const bad = [{ ...ATOMS[0], sources: ['model-said'] }]
  const llm = [{ id: 'model-said', title: 't', publisher: 'p', tier: 'llm', jurisdictions: ['AU', 'NZ'], retrieved: '2026-12-20', via: 'web-fetch', supports: 'x', url: 'https://example.invalid' }]
  assert.throws(() => runEvidenceFactory(fullEvidence(), bad, llm), LibraryRuleError)
  assert.throws(() => assertLibrary(bad, llm), LibraryRuleError)
})

test('every fact an atom reads has a question, and every source is cited by an atom', () => {
  for (const a of ATOMS) for (const f of [...factsIn(a.appliesWhen), ...factsIn(a.check)]) assert.ok(FACTS[f], `${a.id} reads ${f}`)
  const cited = new Set(ATOMS.flatMap(a => a.sources))
  for (const s of SOURCES) assert.ok(cited.has(s.id), `${s.id} is cited by no atom`)
  assert.ok(SOURCES.every(isPrimary))
})

test('no invented numbers: every number in an atom comes from a cited source or is plain counting', () => {
  const nums = t => t.match(/\d+(?:\.\d+)?/g) ?? []
  const COUNTING = new Set([0, 1, 2])
  const conditionNumbers = c => !c ? [] : 'all' in c ? c.all.flatMap(conditionNumbers) : 'any' in c ? c.any.flatMap(conditionNumbers) : 'not' in c ? conditionNumbers(c.not) : typeof c.value === 'number' ? [c.value] : []
  for (const a of ATOMS) {
    const sourceText = a.sources.map(id => SOURCES.find(s => s.id === id)).map(s => `${s.title} ${s.supports}`).join(' ')
    for (const n of [...conditionNumbers(a.appliesWhen), ...conditionNumbers(a.check)]) {
      assert.ok(COUNTING.has(n) || new RegExp(`\\b${n}\\b`).test(sourceText), `${a.id}: threshold ${n} is in no cited source`)
    }
    for (const t of atomTexts(a)) for (const n of nums(t)) {
      assert.ok(new RegExp(`\\b${n.replace('.', '\\.')}\\b`).test(sourceText), `${a.id}: the number ${n} in "${t.slice(0, 50)}" is in no cited source`)
    }
  }
})

// ------------------------------------------------------------------ neutrality
test('no atom, question, notice or engine output uses a verdict word, and the copy rules find nothing', () => {
  const texts = [...ATOMS.flatMap(atomTexts), ...Object.values(FACTS).map(f => f.question), FACTORY_EXPORT_NOTICE, ...Object.values(READING_MEANINGS)]
  for (const t of texts) {
    assert.doesNotMatch(t, VERDICT_WORDS, t)
    assert.deepEqual(findHits(t), [], t)
  }
  const scenarios = [fullEvidence('AU'), fullEvidence('NZ'), { job, jurisdiction: 'AU', samples: [air({ lab: undefined, chainOfCustody: undefined, conditions: { activityNearSampler: 'demolition next door' } })] }]
  for (const ev of scenarios) {
    const out = buildFactoryExport(ev, '2026-12-20T00:00:00Z')
    for (const s of allStrings(out).filter(s => !/^https?:/.test(s))) assert.doesNotMatch(s, VERDICT_WORDS, s.slice(0, 80))
    assert.doesNotMatch(JSON.stringify(out), /"(verdict|pass|fail|passed|failed|cleared|safe|compliant|score)"\s*:/i)
  }
})

test('the verdict-word rule catches the words it is meant to, and not near-misses', () => {
  for (const w of ['pass', 'passed', 'fail', 'failure', 'clear', 'cleared', 'safe', 'compliant', 'compliance', 'approved', 'certified']) assert.match(`The room is ${w}.`, VERDICT_WORDS, w)
  for (const w of ['clearly', 'safety', 'passage', 'unclearness']) assert.doesNotMatch(w, VERDICT_WORDS, w)
  const bad = [{ ...ATOMS[0], says: { ...ATOMS[0].says, consistent: 'The room passed.' } }]
  assert.ok(validateLibrary(bad, SOURCES).some(b => /verdict word "passed"/.test(b)))
})

// ------------------------------------------------------------------ three-valued engine
test('a fully recorded fictional job reads consistent with method on every checking atom, and asks nothing', () => {
  const r = runEvidenceFactory(fullEvidence('AU'))
  const checking = r.findings.filter(f => f.reading !== 'known-limitation')
  assert.ok(checking.length > 20)
  assert.deepEqual(checking.filter(f => f.reading !== 'consistent-with-method').map(f => `${f.atomId} ${f.sampleId} ${f.reading}`), [])
  assert.deepEqual(r.questions, [])
  assert.ok(r.findings.every(f => f.citations.length && f.citations.every(c => c.url || c.doi)))
})

test('missing facts read "cannot be determined" and become questions, core first, then by how many findings they settle', () => {
  const bare = air({ flowCheck: undefined, conditions: undefined, chainOfCustody: undefined, lab: undefined })
  const r = runEvidenceFactory({ job, jurisdiction: 'AU', samples: [bare, air({ id: 'S-2', flowCheck: undefined }), outdoor()] })
  const f = find(r, 'air.conditions-recorded@1', 'S-1')
  assert.equal(f.reading, 'cannot-be-determined')
  assert.deepEqual([...f.missingFacts].sort(), ['air.activityNearSampler', 'air.airFiltrationRunning', 'air.doorsWindows', 'air.hvacOperating'])
  const facts = r.questions.map(q => q.fact)
  assert.ok(facts.includes('air.flowCheckPre') && facts.includes('moisture.readingsRecorded'))
  const rank = q => [q.weight === 'core' ? 0 : 1, -q.settles]
  for (let i = 1; i < r.questions.length; i++) {
    const [a, b] = [rank(r.questions[i - 1]), rank(r.questions[i])]
    assert.ok(a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]), `question ${i} out of order`)
  }
  const flow = r.questions.find(q => q.fact === 'air.flowCheckPre')
  assert.deepEqual(flow.sampleIds, ['S-1', 'S-2'])
  assert.equal(flow.holder, 'field technician')
})

test('outdoor reference: same day and same method only', () => {
  assert.equal(find(runEvidenceFactory(fullEvidence()), 'air.outdoor-reference@1', 'S-1').reading, 'consistent-with-method')
  const otherDay = runEvidenceFactory(fullEvidence('AU', { samples: [air(), air({ id: 'S-2' }), outdoor({ collectedAt: '2026-11-11T09:00:00+10:00', phase: 'before' })] }))
  assert.equal(find(otherDay, 'air.outdoor-reference@1', 'S-1').reading, 'departs-from-method')
  const otherMethod = runEvidenceFactory(fullEvidence('AU', { samples: [air(), air({ id: 'S-2' }), outdoor({ type: 'air-culturable-impaction', durationMin: 5, volumeL: 75 })] }))
  assert.equal(find(otherMethod, 'air.outdoor-reference@1', 'S-1').reading, 'departs-from-method')
})

test('volume arithmetic allows whole-litre rounding only', () => {
  const at = v => find(runEvidenceFactory(fullEvidence('AU', { samples: [air({ volumeL: v }), air({ id: 'S-2' }), outdoor()] })), 'air.volume-arithmetic@1', 'S-1').reading
  assert.equal(at(150), 'consistent-with-method')
  assert.equal(at(150.4), 'consistent-with-method')
  assert.equal(at(151), 'departs-from-method')
  assert.equal(at(75), 'departs-from-method')
  assert.equal(at(undefined), 'cannot-be-determined')
})

test('impaction sampling time is read against the 1 to 10 minutes in the method scope', () => {
  const imp = d => air({ id: 'S-IMP', type: 'air-culturable-impaction', durationMin: d, volumeL: d == null ? undefined : 15 * d })
  const at = d => find(runEvidenceFactory(fullEvidence('AU', { samples: [imp(d)] })), 'air.impaction-duration@1', 'S-IMP').reading
  assert.equal(at(1), 'consistent-with-method')
  assert.equal(at(10), 'consistent-with-method')
  assert.equal(at(12), 'departs-from-method')
  assert.equal(at(0.5), 'departs-from-method')
  assert.equal(at(undefined), 'cannot-be-determined')
  // Spore traps have no duration atom: no fetched primary source gives their range.
  assert.equal(find(runEvidenceFactory(fullEvidence()), 'air.impaction-duration@1', 'S-1'), undefined)
})

test('disturbance and single samples depart from the method; phases by different laboratories are not comparable', () => {
  const r = runEvidenceFactory(fullEvidence('AU', { samples: [air({ conditions: { hvacOperating: true, doorsWindows: 'open', activityNearSampler: 'carpet removal in hallway', airFiltrationRunning: true } }), outdoor()] }))
  assert.equal(find(r, 'air.undisturbed@1', 'S-1').reading, 'departs-from-method')
  assert.equal(find(r, 'air.replicate@1', 'S-1').reading, 'departs-from-method')
  const phases = runEvidenceFactory(fullEvidence('AU', { samples: [air(), air({ id: 'S-0', phase: 'before', collectedAt: '2026-11-10T09:00:00+10:00', lab: { name: 'Other Fictional Lab', accreditationBody: 'NATA', methodAccredited: 'yes', analysisMethod: 'culture' } }), outdoor()] }))
  assert.equal(find(phases, 'air.phase-comparable@1', 'S-1').reading, 'departs-from-method')
  assert.equal(find(runEvidenceFactory(fullEvidence()), 'air.phase-comparable@1', 'S-1'), undefined, 'no other phase, so not applicable')
})

test('chain of custody out of time order departs from the method', () => {
  const r = runEvidenceFactory(fullEvidence('AU', { samples: [air({ chainOfCustody: { collector: 'Fictional Tech', relinquishedAt: '2026-11-15T08:00:00+10:00', receivedByLab: 'Fictional Lab', receivedAt: '2026-11-15T15:00:00+10:00' } })] }))
  assert.equal(find(r, 'custody.time-order@1', 'S-1').reading, 'departs-from-method')
  assert.equal(find(r, 'custody.complete@1', 'S-1').reading, 'consistent-with-method')
})

// ------------------------------------------------------------------ AU / NZ switch
test('the jurisdiction switch picks the national accreditation body: NATA for AU, IANZ for NZ, or an ILAC signatory', () => {
  const au = runEvidenceFactory(fullEvidence('AU'))
  assert.equal(find(au, 'lab.accreditation-au@1', 'S-1').reading, 'consistent-with-method')
  assert.equal(find(au, 'lab.accreditation-nz@1'), undefined)
  const nzWithNata = runEvidenceFactory(fullEvidence('NZ'))
  assert.equal(find(nzWithNata, 'lab.accreditation-au@1'), undefined)
  assert.equal(find(nzWithNata, 'lab.accreditation-nz@1', 'S-1').reading, 'departs-from-method')
  const ianz = s => ({ ...s, lab: { ...s.lab, accreditationBody: 'IANZ' } })
  const nz = runEvidenceFactory(fullEvidence('NZ', { samples: [ianz(air()), ianz(air({ id: 'S-2' })), ianz(outdoor())] }))
  assert.equal(find(nz, 'lab.accreditation-nz@1', 'S-1').reading, 'consistent-with-method')
  const signatory = runEvidenceFactory(fullEvidence('NZ', { extras: { job: moisture, samples: { 'S-1': { 'lab.ilacSignatoryBody': true } } } }))
  assert.equal(find(signatory, 'lab.accreditation-nz@1', 'S-1').reading, 'consistent-with-method')
  assert.equal(find(signatory, 'lab.accreditation-nz@1', 'S-2').reading, 'departs-from-method')
  const sc = scorecard()
  assert.ok(sc.byJurisdiction.AU > 0 && sc.byJurisdiction.NZ > 0)
})

// ------------------------------------------------------------------ surface, moisture, known unknowns
test('surface samples get the surface atoms and the "does not describe the air" known unknown', () => {
  const tape = { id: 'T-1', jobRef: 'CL-TEST-EF1', type: 'tape-lift', setting: 'indoor', location: 'Bedroom 1 wall', collectedAt: '2026-11-15T10:00:00+10:00', phase: 'after', lab: { accreditationBody: 'NATA', methodAccredited: 'yes', analysisMethod: 'direct microscopy' } }
  const r = runEvidenceFactory({ job, jurisdiction: 'AU', samples: [tape], extras: { job: moisture, samples: { 'T-1': { 'surface.purpose': 'show whether cleaning removed visible growth', 'surface.inspectionRecordLinked': false } } } })
  assert.equal(find(r, 'surface.purpose@1', 'T-1').reading, 'consistent-with-method')
  assert.equal(find(r, 'surface.inspection-linked@1', 'T-1').reading, 'departs-from-method')
  assert.equal(find(r, 'surface.not-air@1', 'T-1').reading, 'known-limitation')
  assert.equal(find(r, 'air.outdoor-reference@1', 'T-1'), undefined)
  assert.equal(find(r, 'known-unknown.no-numeric-limit@1'), undefined, 'no air samples, so the airborne-limit note does not apply')
})

test('moisture context: mixed readings depart, absent context is asked for', () => {
  const mixed = runEvidenceFactory(fullEvidence('AU', { extras: { job: { ...moisture, 'moisture.parameterKind': 'mixed', 'moisture.referenceReadingRecorded': false } } }))
  assert.equal(find(mixed, 'moisture.parameter@1').reading, 'departs-from-method')
  assert.equal(find(mixed, 'moisture.reference@1').reading, 'departs-from-method')
  const none = runEvidenceFactory(fullEvidence('AU', { extras: {} }))
  assert.equal(find(none, 'moisture.readings@1').reading, 'cannot-be-determined')
  assert.equal(none.questions[0].fact, 'moisture.readingsRecorded', 'the moisture question settles the most findings, so it comes first')
})

test('known unknowns: no numeric limit, snapshot, hidden growth, and a qPCR index with no local reference scale', () => {
  const r = runEvidenceFactory(fullEvidence('AU', { samples: [air(), air({ id: 'S-2' }), outdoor(), { id: 'D-1', jobRef: 'CL-TEST-EF1', type: 'dust', setting: 'indoor', location: 'Lounge', collectedAt: '2026-11-15T11:00:00+10:00', phase: 'after', lab: { accreditationBody: 'NATA', methodAccredited: 'no', analysisMethod: 'qPCR, ERMI' } }] }))
  for (const id of ['known-unknown.no-numeric-limit@1', 'known-unknown.snapshot@1', 'known-unknown.hidden-growth@1', 'known-unknown.qpcr-index-region@1']) {
    assert.equal(find(r, id).reading, 'known-limitation', id)
  }
  assert.equal(find(r, 'lab.method-on-scope@1', 'D-1').reading, 'departs-from-method')
  assert.equal(find(runEvidenceFactory(fullEvidence()), 'known-unknown.qpcr-index-region@1'), undefined)
})

test('the rank-order basis atom reads one indoor sample per day as a weak basis', () => {
  assert.equal(find(runEvidenceFactory(fullEvidence()), 'interp.rank-order-basis@1').reading, 'consistent-with-method')
  assert.equal(find(runEvidenceFactory(fullEvidence('AU', { samples: [air(), outdoor()] })), 'interp.rank-order-basis@1').reading, 'departs-from-method')
})

test('the same evidence always gives the same result, whatever order the samples arrive in', () => {
  const a = runEvidenceFactory(fullEvidence('AU', { samples: [air(), air({ id: 'S-2', conditions: undefined }), outdoor()] }))
  const b = runEvidenceFactory(fullEvidence('AU', { samples: [outdoor(), air({ id: 'S-2', conditions: undefined }), air()] }))
  assert.deepEqual(a, b)
})

// ------------------------------------------------------------------ open export
test('the export matches its published schema, cites only sources it uses, and leaves out identifying details', () => {
  const schema = JSON.parse(readFileSync(fileURLToPath(new URL('../../docs/evidence-factory-export.schema.json', import.meta.url)), 'utf8'))
  const ex = buildFactoryExport(fullEvidence('NZ'), '2026-12-20T00:00:00Z')
  assert.equal(ex.schemaVersion, FACTORY_EXPORT_VERSION)
  assert.equal(schema.properties.schemaVersion.const, FACTORY_EXPORT_VERSION)
  assert.deepEqual(Object.keys(ex).sort(), Object.keys(schema.properties).sort())
  assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort())
  assert.deepEqual(schema.$defs.finding.properties.reading.enum, READINGS)
  assert.deepEqual(Object.keys(ex.findings[0]).sort(), Object.keys(schema.$defs.finding.properties).sort())
  assert.deepEqual(Object.keys(schema.$defs.question.properties).sort(), ['atomIds', 'fact', 'holder', 'options', 'question', 'sampleIds', 'settles', 'unit', 'weight'])
  assert.equal(ex.job.address, undefined)
  assert.equal(ex.job.client, undefined)
  assert.doesNotMatch(JSON.stringify(ex), /Fictional Way|Fictional Owner/)
  const used = new Set(ex.findings.flatMap(f => f.citations.map(c => c.sourceId)))
  assert.deepEqual(ex.sources.map(s => s.id).sort(), [...used].sort())
  assert.equal(ex.notice, FACTORY_EXPORT_NOTICE)
})

// ------------------------------------------------------------------ calibration and the ratchet
test('calibration: published atoms start trusted; field atoms are promoted only at 20 reviews and a 0.85 lower bound; review only when the upper bound is under 0.70', () => {
  const atoms = [{ id: 'pub', origin: 'published', tier: 'government' }, { id: 'field', origin: 'field', tier: null }, { id: 'thin', origin: 'field', tier: null }, { id: 'bad', origin: 'published', tier: 'peer_reviewed' }]
  const outcomes = [
    ...Array.from({ length: PROMOTION.minJobs }, () => ({ atomId: 'field', agreed: true })),
    { atomId: 'thin', agreed: false }, { atomId: 'thin', agreed: true },
    ...Array.from({ length: 30 }, () => ({ atomId: 'bad', agreed: false })),
    { atomId: 'ghost', agreed: true },
  ]
  const by = Object.fromEntries(calibrate(atoms, outcomes).map(s => [s.atomId, s]))
  assert.equal(by.pub.standing, 'trusted')
  assert.equal(by.field.standing, 'promote')
  assert.ok(by.field.lower >= PROMOTION.minLowerBound)
  assert.equal(by.thin.standing, 'learning')
  assert.equal(by.bad.standing, 'review')
  assert.ok(by.bad.upper < REVIEW_LINE)
  assert.equal(by.ghost, undefined)
  const nineteen = calibrate([{ id: 'f', origin: 'field', tier: null }], Array.from({ length: PROMOTION.minJobs - 1 }, () => ({ atomId: 'f', agreed: true })))
  assert.equal(nineteen[0].standing, 'learning', '19 agreeing reviews are not enough')
})

test('ratchet: every atom is full-chain and the count never falls below the last round', () => {
  const sc = scorecard()
  assert.equal(sc.fullChain, sc.total)
  assert.ok(sc.fullChain >= RATCHET_FLOOR, `full-chain atoms fell to ${sc.fullChain}, below the floor of ${RATCHET_FLOOR}`)
  assert.equal(sc.primarySources, sc.sources)
})
