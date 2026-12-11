// The one owner of the id format for jobs, records and findings (UNI-3902).
// Every writer uses it: the browser builds ids with the builders below, and every API route and the AI request
// schema parse ids with the zod schemas below. Nothing else defines what an id looks like.
//   job      CL-<4 digits>-<3 to 9 digits>   e.g. CL-2025-041
//   record   DOC-<3 to 9 digits>             e.g. DOC-021
//   finding  F-<2 to 9 digits>               e.g. F-03
import { z } from 'zod'

export const JOB_ID = /^CL-\d{4}-\d{3,9}$/
export const RECORD_ID = /^DOC-\d{3,9}$/
export const FINDING_ID = /^F-\d{2,9}$/

export const JobId = z.string().regex(JOB_ID, 'Invalid job id')
export const RecordId = z.string().regex(RECORD_ID, 'Invalid record id')
export const FindingId = z.string().regex(FINDING_ID, 'Invalid finding id')

export const jobId = (year: number, n: number) => `CL-${String(year).padStart(4, '0')}-${String(n).padStart(3, '0')}`
export const recordId = (n: number) => `DOC-${String(n).padStart(3, '0')}`
export const findingId = (n: number) => `F-${String(n).padStart(2, '0')}`

// The number part of an id, or 0 when it has none. Used to find the next free number.
export const idNumber = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? 0)

// The next free job id for a year, given the job ids already held.
export function nextJobId(held: string[], year: number) {
  const prefix = `CL-${String(year).padStart(4, '0')}-`
  return jobId(year, Math.max(0, ...held.filter(id => id.startsWith(prefix)).map(idNumber)) + 1)
}

// Tokens in free text that look like a code a reader could take for an id: letters, a hyphen or underscore, then a
// part with a digit (DOC-999, DOC_999, LONGRECORDCODE-999, REC-9), or one of our own prefixes followed by a space, a
// dot or nothing (DOC 999, DOC999, CL.2025). A held id must match one of these, so every id the app can hold is
// covered, and anything near it is caught too. Fails closed: a code like COVID-19 also counts.
const CODE_SHAPES = [/\b[A-Za-z]{1,20}[-_][A-Za-z0-9][A-Za-z0-9._-]*/g, /\b(?:DOC|CL)[\s.]?\d[A-Za-z0-9._-]*/gi]
export function idLikeTokens(text: string): string[] {
  const found = CODE_SHAPES.flatMap(shape => text.match(shape) ?? [])
  return Array.from(new Set(found.map(t => t.replace(/[._-]+$/, '').toUpperCase()).filter(t => /\d/.test(t))))
}
