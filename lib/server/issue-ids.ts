// Issues new job, record and finding numbers for one business (UNI-3904). The browser asks for a number before it
// creates an item, so no edit window, upload or citation can ever hold a number that another tab might also take.
// One UPDATE per request: the row lock makes concurrent requests wait their turn, and each one moves the counter up
// from the latest committed value. The counter never goes below the highest number the business already holds (the
// sample job, rows saved before this counter existed), so an issued number is always new. It never goes down, so a
// deleted number is never issued again.
import { db } from '@/lib/server/db'
import { HttpError } from '@/lib/server/http'
import { findingId, jobId, recordId } from '@/lib/ids'

export type IdKind = 'job' | 'record' | 'finding'

async function advance(organisationId: string, kind: IdKind, count: number): Promise<bigint | undefined> {
  // Table and column names cannot be query parameters, so each kind has its own fixed statement.
  const rows = kind === 'job'
    ? await db.$queryRaw<{ last: bigint }[]>`UPDATE "Organisation" SET "jobSeq" = GREATEST("jobSeq", (SELECT COALESCE(MAX(substring(ref from '[0-9]+$')::bigint), 0) FROM "Job" WHERE "organisationId" = ${organisationId})) + ${count} WHERE id = ${organisationId} RETURNING "jobSeq" AS last`
    : kind === 'record'
      ? await db.$queryRaw<{ last: bigint }[]>`UPDATE "Organisation" SET "recordSeq" = GREATEST("recordSeq", (SELECT COALESCE(MAX(substring(ref from '[0-9]+$')::bigint), 0) FROM "Record" WHERE "organisationId" = ${organisationId})) + ${count} WHERE id = ${organisationId} RETURNING "recordSeq" AS last`
      : await db.$queryRaw<{ last: bigint }[]>`UPDATE "Organisation" SET "findingSeq" = GREATEST("findingSeq", (SELECT COALESCE(MAX(substring(ref from '[0-9]+$')::bigint), 0) FROM "Finding" WHERE "organisationId" = ${organisationId})) + ${count} WHERE id = ${organisationId} RETURNING "findingSeq" AS last`
  return rows[0]?.last
}

export async function issueIds(organisationId: string, kind: IdKind, count: number, year = new Date().getFullYear()): Promise<string[]> {
  const last = await advance(organisationId, kind, count)
  if (last === undefined) throw new HttpError(404, 'Workspace not found')
  const first = Number(last) - count + 1
  const make = kind === 'job' ? (n: number) => jobId(year, n) : kind === 'record' ? recordId : findingId
  return Array.from({ length: count }, (_, i) => make(first + i))
}
