// Evidence factory (UNI-3607), slice 1: the rules every atom must meet, enforced in code.
//
// The primary-source rule (Phill, voice brief 17/12/2026): Colosseum's method is built from primary sources
// (papers, datasets, government guidance, standards cited not quoted), never from what a language model already
// knows. validateLibrary() returns every breach; assertLibrary() throws on any, and the engine calls it before
// it evaluates anything, so a library that breaks the rule cannot produce output at all.
//
// The neutrality rule: a Colosseum report is a neutral evidence report, never a health, clearance or compliance
// finding. Atom text and engine output use "consistent with", "departs from" and "cannot be determined", never
// verdict words.
import { FACTS } from './facts'
import { FORBIDDEN_TIERS, PRIMARY_TIERS, type Condition, type EvidenceAtom, type Source } from './types'

import { VERDICT_WORDS as WORDS } from './verdict-words.mjs'

/** Verdict words no atom or engine output may use (patterns kept in verdict-words.mjs, out of the copy scan). */
export const VERDICT_WORDS: RegExp = WORDS

const ID_FORMAT = /^[a-z][a-z-]*(\.[a-z0-9][a-z0-9-]*)+@[1-9]\d*$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

export function factsIn(c: Condition | undefined): string[] {
  if (!c) return []
  if ('all' in c) return c.all.flatMap(factsIn)
  if ('any' in c) return c.any.flatMap(factsIn)
  if ('not' in c) return factsIn(c.not)
  return [c.fact]
}

export const isPrimary = (s: Source) => PRIMARY_TIERS.includes(s.tier) && Boolean(s.url || s.doi)

/** Every text an atom can put in front of a reader. */
export const atomTexts = (a: EvidenceAtom) =>
  [a.title, a.mechanism, a.verification.method, a.verification.criterion, ...Object.values(a.says)].filter((t): t is string => typeof t === 'string')

export function validateLibrary(atoms: readonly EvidenceAtom[], sources: readonly Source[]): string[] {
  const out: string[] = []
  const byId = new Map(sources.map(s => [s.id, s]))
  const seenSource = new Set<string>()
  for (const s of sources) {
    if (seenSource.has(s.id)) out.push(`source ${s.id}: duplicate id`)
    seenSource.add(s.id)
    if (FORBIDDEN_TIERS.includes(s.tier)) out.push(`source ${s.id}: tier "${s.tier}" is not a source`)
    if (!DATE.test(s.retrieved)) out.push(`source ${s.id}: no retrieval date`)
    if (!s.url && !s.doi) out.push(`source ${s.id}: no URL or DOI`)
    if (!s.supports.trim()) out.push(`source ${s.id}: does not say what it supports`)
    const v = s.supports.match(VERDICT_WORDS)
    if (v) out.push(`source ${s.id}: verdict word "${v[0]}" in what it supports`)
  }
  const seenAtom = new Set<string>()
  for (const a of atoms) {
    const where = `atom ${a.id}`
    if (!ID_FORMAT.test(a.id)) out.push(`${where}: id must look like area.name@version`)
    if (seenAtom.has(a.id)) out.push(`${where}: duplicate id`)
    seenAtom.add(a.id)
    if (!a.sources.length) out.push(`${where}: cites no source`)
    const cited = a.sources.map(id => byId.get(id))
    a.sources.forEach((id, i) => { if (!cited[i]) out.push(`${where}: cites unknown source ${id}`) })
    for (const s of cited) if (s && FORBIDDEN_TIERS.includes(s.tier)) out.push(`${where}: cites ${s.id}, whose tier "${s.tier}" is not allowed`)
    const primary = cited.filter((s): s is Source => Boolean(s && isPrimary(s)))
    if (!primary.length) out.push(`${where}: no primary source with a URL or DOI`)
    for (const j of a.jurisdictions) {
      if (!primary.some(s => s.jurisdictions.includes(j))) out.push(`${where}: no primary source speaks for ${j}`)
    }
    if (!a.mechanism.trim()) out.push(`${where}: no mechanism (BECAUSE)`)
    if (!a.verification.criterion.trim() || !a.verification.method.trim()) out.push(`${where}: no verification (PROVE)`)
    if (a.check) {
      if (!a.says.consistent || !(a.says.inconsistent || a.says.undetermined)) out.push(`${where}: a checking atom needs consistent text and at least one other result text`)
    } else if (!a.says.limitation) {
      out.push(`${where}: a limitation atom needs limitation text`)
    }
    for (const f of [...factsIn(a.appliesWhen), ...factsIn(a.check)]) {
      if (!FACTS[f]) out.push(`${where}: reads fact ${f}, which has no entry in FACTS`)
    }
    for (const t of atomTexts(a)) {
      const m = t.match(VERDICT_WORDS)
      if (m) out.push(`${where}: verdict word "${m[0]}" in "${t.slice(0, 60)}"`)
    }
  }
  return out
}

export class LibraryRuleError extends Error {
  constructor(public readonly breaches: string[]) {
    super(`Evidence library breaks ${breaches.length} rule(s): ${breaches.slice(0, 5).join('; ')}`)
  }
}

export function assertLibrary(atoms: readonly EvidenceAtom[], sources: readonly Source[]): void {
  const breaches = validateLibrary(atoms, sources)
  if (breaches.length) throw new LibraryRuleError(breaches)
}
