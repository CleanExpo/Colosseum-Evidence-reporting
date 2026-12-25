// Evidence factory (UNI-3607), slice 1: the engine.
//
// Applies the evidence atoms to one job's evidence with three-valued logic:
//   true    -> the record is consistent with what the method expects
//   false   -> the record departs from it
//   unknown -> a fact is missing: the finding reads "cannot be determined from this evidence", and the missing
//              fact becomes a question, ranked by how many findings its answer would settle (core atoms first).
// Limitation atoms add the known unknowns: what this kind of evidence cannot show, whatever the record says.
//
// Pure and deterministic: no I/O, no clock, no AI call. The same evidence always gives the same output, which is
// what makes it auditable. The library is checked against the primary-source and neutrality rules before any
// evaluation; a library that breaks them throws instead of producing output.
import { ATOMS } from './atoms'
import { FACTS, jobFacts, sampleFacts, type JobEvidence } from './facts'
import { assertLibrary } from './rules'
import { SOURCES, sourceById } from './sources'
import type { Condition, EvidenceArea, EvidenceAtom, FactValue, Facts, Jurisdiction, Source, Weight } from './types'

export const LIBRARY_VERSION = '2026-12-20.1'

export type Reading = 'consistent-with-method' | 'departs-from-method' | 'cannot-be-determined' | 'known-limitation'
export const READINGS: readonly Reading[] = ['consistent-with-method', 'departs-from-method', 'cannot-be-determined', 'known-limitation']

type Tri = { value: boolean | null; missing: string[] }
const known = (v: FactValue | undefined): v is FactValue => v !== undefined && v !== ''

export function evaluate(c: Condition, facts: Facts): Tri {
  if ('all' in c) {
    const parts = c.all.map(p => evaluate(p, facts))
    if (parts.some(p => p.value === false)) return { value: false, missing: [] }
    const missing = parts.flatMap(p => p.missing)
    return missing.length ? { value: null, missing } : { value: true, missing: [] }
  }
  if ('any' in c) {
    const parts = c.any.map(p => evaluate(p, facts))
    if (parts.some(p => p.value === true)) return { value: true, missing: [] }
    const missing = parts.flatMap(p => p.missing)
    return missing.length ? { value: null, missing } : { value: false, missing: [] }
  }
  if ('not' in c) {
    const r = evaluate(c.not, facts)
    return r.value === null ? r : { value: !r.value, missing: [] }
  }
  const v = facts[c.fact]
  if (c.op === 'known') return known(v) ? { value: true, missing: [] } : { value: null, missing: [c.fact] }
  if (!known(v)) return { value: null, missing: [c.fact] }
  switch (c.op) {
    case 'truthy': return { value: v === true || v === 'true' || v === 'yes', missing: [] }
    case 'eq': return { value: String(v) === String(c.value), missing: [] }
    case 'in': return { value: c.value.map(String).includes(String(v)), missing: [] }
    default: {
      const n = typeof v === 'number' ? v : Number(v)
      if (!Number.isFinite(n)) return { value: null, missing: [c.fact] }
      const ok = c.op === 'gt' ? n > c.value : c.op === 'gte' ? n >= c.value : c.op === 'lt' ? n < c.value : n <= c.value
      return { value: ok, missing: [] }
    }
  }
}

export type Citation = { sourceId: string; tier: Source['tier']; title: string; publisher: string; url?: string; doi?: string; section?: string }

export type Finding = {
  atomId: string
  area: EvidenceArea
  title: string
  /** Null for a job-level atom. */
  sampleId: string | null
  reading: Reading
  statement: string
  /** Facts the record lacks for this finding. Empty unless the reading is cannot-be-determined. */
  missingFacts: string[]
  mechanism: string
  verification: EvidenceAtom['verification']
  citations: Citation[]
}

export type MissingEvidenceQuestion = {
  fact: string
  question: string
  holder: string
  unit?: string
  options?: readonly string[]
  /** How many findings the answer would settle. */
  settles: number
  weight: Weight
  /** Samples the question is about; empty for job-level facts. */
  sampleIds: string[]
  atomIds: string[]
}

export type FactoryResult = {
  libraryVersion: string
  jurisdiction: Jurisdiction
  findings: Finding[]
  questions: MissingEvidenceQuestion[]
  counts: Record<Reading, number> & { notApplicable: number }
}

const citationFor = (id: string): Citation => {
  const s = sourceById(id)!
  return { sourceId: s.id, tier: s.tier, title: s.title, publisher: s.publisher, url: s.url, doi: s.doi, section: s.section }
}

const fallback = 'This cannot be determined from this evidence.'

export function runEvidenceFactory(ev: JobEvidence, atoms: readonly EvidenceAtom[] = ATOMS, sources: readonly Source[] = SOURCES): FactoryResult {
  assertLibrary(atoms, sources)
  const findings: Finding[] = []
  const pending = new Map<string, { settles: number; weight: Weight; sampleIds: Set<string>; atomIds: Set<string> }>()
  const counts = { 'consistent-with-method': 0, 'departs-from-method': 0, 'cannot-be-determined': 0, 'known-limitation': 0, notApplicable: 0 }
  const jf = jobFacts(ev)
  const samples = [...ev.samples].sort((a, b) => a.id.localeCompare(b.id))

  const apply = (atom: EvidenceAtom, facts: Facts, sampleId: string | null) => {
    const base = { atomId: atom.id, area: atom.area, title: atom.title, sampleId, mechanism: atom.mechanism, verification: atom.verification, citations: atom.sources.map(citationFor) }
    const ask = (missing: string[]) => {
      for (const f of new Set(missing)) {
        const p = pending.get(f) ?? { settles: 0, weight: 'supporting' as Weight, sampleIds: new Set<string>(), atomIds: new Set<string>() }
        p.settles += 1
        if (atom.weight === 'core') p.weight = 'core'
        if (sampleId) p.sampleIds.add(sampleId)
        p.atomIds.add(atom.id)
        pending.set(f, p)
      }
    }
    const applies = evaluate(atom.appliesWhen, facts)
    if (applies.value === false) { counts.notApplicable++; return }
    if (applies.value === null) {
      findings.push({ ...base, reading: 'cannot-be-determined', statement: atom.says.undetermined ?? fallback, missingFacts: [...new Set(applies.missing)] })
      counts['cannot-be-determined']++
      ask(applies.missing)
      return
    }
    if (!atom.check) {
      findings.push({ ...base, reading: 'known-limitation', statement: atom.says.limitation!, missingFacts: [] })
      counts['known-limitation']++
      return
    }
    const r = evaluate(atom.check, facts)
    if (r.value === true) {
      findings.push({ ...base, reading: 'consistent-with-method', statement: atom.says.consistent!, missingFacts: [] })
      counts['consistent-with-method']++
    } else if (r.value === false) {
      findings.push({ ...base, reading: 'departs-from-method', statement: atom.says.inconsistent ?? atom.says.undetermined ?? fallback, missingFacts: [] })
      counts['departs-from-method']++
    } else {
      findings.push({ ...base, reading: 'cannot-be-determined', statement: atom.says.undetermined ?? fallback, missingFacts: [...new Set(r.missing)] })
      counts['cannot-be-determined']++
      ask(r.missing)
    }
  }

  for (const atom of atoms) {
    if (!atom.jurisdictions.includes(ev.jurisdiction)) continue
    if (atom.scope === 'job') apply(atom, jf, null)
    else for (const s of samples) apply(atom, { ...jf, ...sampleFacts(ev, s) }, s.id)
  }

  const questions: MissingEvidenceQuestion[] = [...pending.entries()]
    .filter(([fact]) => FACTS[fact])
    .map(([fact, p]) => ({
      fact, question: FACTS[fact].question, holder: FACTS[fact].holder, unit: FACTS[fact].unit, options: FACTS[fact].options,
      settles: p.settles, weight: p.weight, sampleIds: [...p.sampleIds].sort(), atomIds: [...p.atomIds].sort(),
    }))
    .sort((a, b) => Number(a.weight !== 'core') - Number(b.weight !== 'core') || b.settles - a.settles || a.fact.localeCompare(b.fact))

  return { libraryVersion: LIBRARY_VERSION, jurisdiction: ev.jurisdiction, findings, questions, counts }
}
