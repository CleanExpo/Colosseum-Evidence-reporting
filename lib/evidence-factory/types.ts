// Evidence factory (UNI-3607), slice 1: core types.
//
// An evidence atom is one unit of Colosseum's own method: a single, versioned check on sampling evidence,
// written down completely so a machine can apply it, a reader can audit it, and job outcomes can grade it.
//
//   WHEN     the atom applies       (appliesWhen: a machine-checkable condition over evidence facts)
//   CHECK    what the record shows  (check: consistent / inconsistent / cannot be determined)
//   BECAUSE  the mechanism          (in Colosseum's own words, never copied from a source)
//   PROVE    the verification       (what evidence would settle the question)
//   PER      tiered sources         (at least one PRIMARY source with a URL or DOI, fetched and dated)
//   SCORED   by outcomes            (Beta calibration, see calibration.ts)
//
// An atom with no CHECK is a "limitation" atom: a known unknown, stating what this kind of evidence
// cannot show. Nothing here is a health, remediation or building finding. Pure types: no framework,
// database or network imports, so the module can move into the shared engine unchanged.

export type Jurisdiction = 'AU' | 'NZ'
export const JURISDICTIONS: readonly Jurisdiction[] = ['AU', 'NZ']

export type EvidenceArea = 'air-validity' | 'laboratory' | 'custody' | 'surface' | 'moisture' | 'interpretation'
export const EVIDENCE_AREAS: readonly EvidenceArea[] = ['air-validity', 'laboratory', 'custody', 'surface', 'moisture', 'interpretation']

/**
 * Where a source's authority comes from. Only the PRIMARY tiers count towards the primary-source rule.
 * `llm` and `none` exist so the rule can name and refuse them if they ever arrive from data rather than code.
 */
export type SourceTier =
  | 'government' // AU, NZ or other government or intergovernmental guidance
  | 'standard' // a published standard, cited by number and scope only
  | 'peer_reviewed' // journal literature, located by DOI and PubMed id
  | 'accreditation_body' // a national accreditation body or the international arrangement they sign
  | 'professional_body' // trade or professional association guidance (supporting only, never primary)
  | 'derivation' // arithmetic or logic on the record itself (supporting only, never primary)
  | 'llm' // what a language model says: never allowed
  | 'none'

export const PRIMARY_TIERS: readonly SourceTier[] = ['government', 'standard', 'peer_reviewed', 'accreditation_body']
export const FORBIDDEN_TIERS: readonly SourceTier[] = ['llm', 'none']

export type Source = {
  id: string
  title: string
  publisher: string
  year?: number
  url?: string
  doi?: string
  pmid?: string
  tier: SourceTier
  /** Jurisdictions the source speaks for. Overseas sources are marked with both, as background. */
  jurisdictions: readonly Jurisdiction[]
  /** YYYY-MM-DD the source was fetched and read for this library. */
  retrieved: string
  /** How it was fetched, so a reviewer can repeat it. */
  via: 'web-fetch' | 'pubmed'
  /** What this library takes from the source, paraphrased. Never a quotation of standards text. */
  supports: string
  /** Section, clause or page, where the source has one. */
  section?: string
}

/** Facts for one evaluation. A missing key means "not in the record". */
export type FactValue = string | number | boolean
export type Facts = Record<string, FactValue | undefined>

export type Condition =
  | { fact: string; op: 'eq'; value: FactValue }
  | { fact: string; op: 'in'; value: readonly FactValue[] }
  | { fact: string; op: 'gte' | 'lte' | 'gt' | 'lt'; value: number }
  | { fact: string; op: 'truthy' }
  /** True when the fact is recorded at all, whatever its value. */
  | { fact: string; op: 'known' }
  | { all: readonly Condition[] }
  | { any: readonly Condition[] }
  | { not: Condition }

export type Verification = {
  /** How a reader would check this, in plain words. */
  method: string
  /** What the evidence would need to show for the record to be consistent with the method. Qualitative unless a fetched source gives a number. */
  criterion: string
}

/** How much an atom matters when its facts are missing; drives the order of questions. */
export type Weight = 'core' | 'supporting'

export type EvidenceAtom = {
  /** Stable, versioned id, e.g. "air.outdoor-reference@1". Change the text, bump the version. */
  id: string
  area: EvidenceArea
  title: string
  /** Evaluated once per sample, or once per job. */
  scope: 'sample' | 'job'
  jurisdictions: readonly Jurisdiction[]
  appliesWhen: Condition
  /** Absent for a limitation atom (a known unknown). */
  check?: Condition
  /** Neutral statements for each result. */
  says: { consistent?: string; inconsistent?: string; undetermined?: string; limitation?: string }
  mechanism: string
  verification: Verification
  /** Ids into SOURCES. */
  sources: readonly string[]
  weight: Weight
}

export type FactSpec = {
  key: string
  type: 'boolean' | 'number' | 'enum' | 'text'
  /** The question to ask when the fact is missing, in plain words. */
  question: string
  /** Who is most likely to hold the answer. */
  holder: 'field technician' | 'laboratory' | 'assessor' | 'job record'
  options?: readonly string[]
  unit?: string
}
