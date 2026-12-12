// The one owner of the report-draft request shape. The route parses with it, so every field the template draft and
// the AI prompt read is present and has the right type: a sparse or malformed body gets a 422, never a crash.
// Unknown keys are dropped, so nothing outside this list is sent to an AI provider.
import { z } from 'zod'
import type { DraftRequest } from '@/lib/report-draft'
import { FindingId, JobId, RecordId, RecordRef } from '@/lib/ids'

const text = (max: number) => z.string().max(max)
const refs = z.array(RecordRef).max(100)

export const DraftRequestSchema = z.object({
  job: z.object({
    id: JobId,
    name: text(300),
    address: text(500),
    client: text(300),
    incidentDate: text(100),
    description: text(5000),
  }),
  records: z.array(z.object({
    id: RecordId,
    name: text(500),
    type: text(200),
    date: text(100),
    status: text(100),
    excerpt: text(2000).optional(),
  })).max(300),
  findings: z.array(z.object({
    id: FindingId,
    title: text(500),
    body: text(5000),
    status: text(100),
    support: refs,
    conflict: refs,
    gap: text(2000),
    question: text(2000),
    holder: text(300),
  })).max(100),
  organisation: text(300).optional(),
}) satisfies z.ZodType<DraftRequest>
