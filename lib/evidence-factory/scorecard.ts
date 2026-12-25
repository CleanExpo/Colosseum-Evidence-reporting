// Evidence factory (UNI-3607), slice 1: the ratchet metric.
//
// Metric: FULL-CHAIN ATOMS. An atom is full-chain when it carries every link:
//   WHEN (a machine-checkable condition) + CHECK or LIMITATION text + BECAUSE (mechanism)
//   + PROVE (verification method and criterion) + PER (at least one primary source with a URL or DOI,
//   for every jurisdiction it claims) + every fact it reads has a question to ask when it is missing.
// RATCHET_FLOOR is the count the last round reached. A test fails if the library falls below it, so each round
// can only hold or raise the number; raise the floor in the same change that adds atoms.
import { ATOMS } from './atoms'
import { FACTS } from './facts'
import { factsIn, isPrimary } from './rules'
import { SOURCES } from './sources'
import { EVIDENCE_AREAS, JURISDICTIONS, type EvidenceArea, type EvidenceAtom, type Jurisdiction, type Source } from './types'

export const RATCHET_FLOOR = 27

export function isFullChain(a: EvidenceAtom, sources: readonly Source[] = SOURCES): boolean {
  const primary = a.sources.map(id => sources.find(s => s.id === id)).filter((s): s is Source => Boolean(s && isPrimary(s)))
  return Boolean(
    factsIn(a.appliesWhen).length &&
    (a.check ? a.says.consistent : a.says.limitation) &&
    a.mechanism.trim() &&
    a.verification.method.trim() && a.verification.criterion.trim() &&
    a.jurisdictions.every(j => primary.some(s => s.jurisdictions.includes(j))) &&
    [...factsIn(a.appliesWhen), ...factsIn(a.check)].every(f => FACTS[f]),
  )
}

export function scorecard(atoms: readonly EvidenceAtom[] = ATOMS, sources: readonly Source[] = SOURCES) {
  const area = (x: EvidenceArea) => atoms.filter(a => a.area === x)
  return {
    total: atoms.length,
    fullChain: atoms.filter(a => isFullChain(a, sources)).length,
    limitations: atoms.filter(a => !a.check).length,
    byArea: Object.fromEntries(EVIDENCE_AREAS.map(x => [x, { atoms: area(x).length, fullChain: area(x).filter(a => isFullChain(a, sources)).length }])) as Record<EvidenceArea, { atoms: number; fullChain: number }>,
    byJurisdiction: Object.fromEntries(JURISDICTIONS.map(j => [j, atoms.filter(a => a.jurisdictions.includes(j)).length])) as Record<Jurisdiction, number>,
    sources: sources.length,
    primarySources: sources.filter(isPrimary).length,
  }
}
