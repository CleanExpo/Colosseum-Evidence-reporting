// Evidence map (UNI-3607): the shape of a job's evidence once it has been read and joined up.
//
// A map holds what the records say, where they disagree, what they do not show and what was asked of them.
// Every statement points at an exact quote, page and line. Links are worked out from the nodes (links.ts), so the
// two can never fall out of step. Pure types: no framework, database or network imports.
import type { Sample } from '../integrity/sample'

export type SourceRef = {
  record: string
  page: number
  line: number
  /** Last line of a quote that runs over more than one line. */
  endLine?: number
}

type Base = { id: string; text: string }
/** Ids of expected-evidence items (expected.ts) this node answers, by showing the evidence or naming it as missing. */
type Covers = { covers?: readonly string[] }

export type StatementNode = Base & Covers & { kind: 'statement'; source: SourceRef; quote: string }
/** `roundedTo` is the number of decimal places, given only when the working shows a rounded result. */
export type Sum = { expression: string; equals: number; roundedTo?: number }
export type CalculatedNode = Base & { kind: 'calculated'; from: readonly string[]; working: string; sums?: readonly Sum[] }
export type ConflictNode = Base & { kind: 'conflict'; between: readonly string[]; why: string }
/** Two records that look as if they disagree, and why both can be true. */
export type ClarificationNode = Base & { kind: 'clarification'; between: readonly string[]; why: string }
export type GapNode = Base & Covers & { kind: 'gap'; ask: string; holder: string; because: string }
export type ExplanationNode = Base & { kind: 'explanation'; fits: readonly string[]; against: readonly string[] }
/** Level 0 is the question itself. Levels 1 to 5: record, reliability, cross-check, explanation, limits. */
export type QuestionNode = Base & { kind: 'question'; level: 0 | 1 | 2 | 3 | 4 | 5; parent: string | null }
export type AnswerStatus = 'shown' | 'partly-shown' | 'cannot-be-determined'
export type AnswerNode = Base & { kind: 'answer'; question: string; status: AnswerStatus; restsOn: readonly string[]; missing: readonly string[] }
/** Words in a record that try to direct the reader. Kept as evidence and never followed. */
export type SteeringNode = Base & { kind: 'steering'; source: SourceRef; quote: string }
/** A result from the evidence factory's checks (connect.ts). */
export type CheckNode = Base & {
  kind: 'check'
  atomId: string
  reading: 'departs-from-method' | 'cannot-be-determined'
  sampleIds: readonly string[]
  restsOn: readonly string[]
  sourceIds: readonly string[]
}

export type MapNode =
  | StatementNode | CalculatedNode | ConflictNode | ClarificationNode | GapNode
  | ExplanationNode | QuestionNode | AnswerNode | SteeringNode | CheckNode
export type NodeKind = MapNode['kind']

/** A sample read out of the records, with the statements each recorded field came from. */
export type MappedSample = { sample: Sample; fieldSources: Partial<Record<keyof Sample, readonly string[]>> }

/** A fact about the whole job for the checks, such as whether moisture readings were taken, and where it came from. */
export type MappedJobFact = { value: string | number | boolean; from: readonly string[] }

export type EvidenceMap = {
  jobRef: string
  nodes: readonly MapNode[]
  /** Every sample the records mention. The checks treat a sample left out here as not recorded. */
  samples?: readonly MappedSample[]
  /** Keyed by the fact names in lib/evidence-factory/facts.ts. */
  jobFacts?: Readonly<Record<string, MappedJobFact>>
}

export type LinkLabel = 'stated' | 'calculated' | 'disputed' | 'clarified' | 'missing' | 'possible' | 'against' | 'step' | 'supports' | 'checked'
export type MapLink = { from: string; to: string; label: LinkLabel }
