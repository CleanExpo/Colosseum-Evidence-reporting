// Evidence factory (UNI-3607), slice 1: the learning loop (SCORED).
//
// When a finding is later reviewed (by the four-model review on UNI-3776, by a re-test, or by the laboratory
// answering a question), the review either agrees with what the atom said or does not. Each atom keeps a
// Beta(alpha, beta) belief about how often reviews agree with it. The prior depends on the strength of its best
// primary source; an atom learned from Colosseum's own jobs starts at an even prior and must earn its place.
//
// Decisions use credible bounds, not the average: a field-learned atom is promoted only with at least 20 reviewed
// jobs and a lower bound of 0.85 or more; any atom is flagged for human review only when even its upper bound is
// below 0.70, so thin evidence reads as "learning", never as a fault. Nothing changes an atom silently.
import { PRIMARY_TIERS, type EvidenceAtom, type Source, type SourceTier } from './types'

export type Belief = { alpha: number; beta: number }
export type ReviewOutcome = { atomId: string; agreed: boolean }
export type Origin = 'published' | 'field'

export const TIER_PRIOR: Partial<Record<SourceTier, Belief>> = {
  government: { alpha: 19, beta: 1 },
  standard: { alpha: 19, beta: 1 },
  accreditation_body: { alpha: 19, beta: 1 },
  peer_reviewed: { alpha: 9, beta: 1 },
}
export const FIELD_PRIOR: Belief = { alpha: 1, beta: 1 }
export const PROMOTION = { minJobs: 20, minLowerBound: 0.85 } as const
export const REVIEW_LINE = 0.7

/** The strongest primary tier an atom cites; the order of PRIMARY_TIERS is strongest first. */
export function atomTier(atom: EvidenceAtom, sources: readonly Source[]): SourceTier | null {
  const tiers = atom.sources.map(id => sources.find(s => s.id === id)?.tier).filter((t): t is SourceTier => Boolean(t))
  return PRIMARY_TIERS.find(t => tiers.includes(t)) ?? null
}

export const mean = (b: Belief) => b.alpha / (b.alpha + b.beta)

/** Normal approximation to the 95% credible interval of a Beta belief, clamped to [0, 1]. */
export function bounds(b: Belief): { lower: number; upper: number } {
  const n = b.alpha + b.beta
  const m = b.alpha / n
  const sd = Math.sqrt((m * (1 - m)) / (n + 1))
  return { lower: Math.max(0, m - 1.96 * sd), upper: Math.min(1, m + 1.96 * sd) }
}

export type AtomStanding = { atomId: string; origin: Origin; belief: Belief; reviews: number; mean: number; lower: number; upper: number; standing: 'trusted' | 'learning' | 'promote' | 'review' }

export function calibrate(atoms: readonly { id: string; origin: Origin; tier: SourceTier | null }[], outcomes: readonly ReviewOutcome[]): AtomStanding[] {
  const beliefs = new Map<string, Belief>()
  const reviews = new Map<string, number>()
  for (const a of atoms) beliefs.set(a.id, a.origin === 'field' || !a.tier ? { ...FIELD_PRIOR } : { ...(TIER_PRIOR[a.tier] ?? FIELD_PRIOR) })
  for (const o of outcomes) {
    const b = beliefs.get(o.atomId)
    if (!b) continue // an outcome for an unknown atom is ignored; it never creates one
    beliefs.set(o.atomId, o.agreed ? { alpha: b.alpha + 1, beta: b.beta } : { alpha: b.alpha, beta: b.beta + 1 })
    reviews.set(o.atomId, (reviews.get(o.atomId) ?? 0) + 1)
  }
  return atoms.map(a => {
    const belief = beliefs.get(a.id)!
    const n = reviews.get(a.id) ?? 0
    const { lower, upper } = bounds(belief)
    let standing: AtomStanding['standing']
    if (n > 0 && upper < REVIEW_LINE) standing = 'review'
    else if (a.origin === 'field') standing = n >= PROMOTION.minJobs && lower >= PROMOTION.minLowerBound ? 'promote' : 'learning'
    else standing = 'trusted'
    return { atomId: a.id, origin: a.origin, belief, reviews: n, mean: mean(belief), lower, upper, standing }
  })
}
