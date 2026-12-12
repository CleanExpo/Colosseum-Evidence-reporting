// Upload one evidence file. Creates or updates the record and stores the file with it.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { JobId, RecordId } from '@/lib/ids'
import { audit } from '@/lib/server/audit'
import { env } from '@/lib/server/env'
import { assertSameOrigin, handle, HttpError, rateLimit, requireUser } from '@/lib/server/http'
import { contentMatches, safeFileName } from '@/lib/server/sniff'

export const runtime = 'nodejs'

const ALLOWED = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf|text\/(plain|csv)|application\/(vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document)|vnd\.ms-excel|msword)|message\/rfc822|application\/vnd\.ms-outlook)$/
const Meta = z.object({ ref: RecordId, jobRef: JobId, key: z.string().trim().min(1).max(64), type: z.string().trim().min(1).max(80), date: z.string().trim().max(60) })

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  rateLimit(`upload:${user.organisationId}`, 300, 60 * 60 * 1000)
  const maxMb = env().UPLOAD_MAX_MB
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > (maxMb + 1) * 1024 * 1024) throw new HttpError(413, `Files can be up to ${maxMb} MB`)

  const form = await request.formData().catch(() => { throw new HttpError(400, 'Expected a file upload') })
  const file = form.get('file')
  if (!(file instanceof File)) throw new HttpError(400, 'No file attached')
  if (file.size === 0) throw new HttpError(422, 'That file is empty', 'empty_file')
  if (file.size > maxMb * 1024 * 1024) throw new HttpError(413, `Files can be up to ${maxMb} MB`)
  const mime = file.type || 'application/octet-stream'
  if (!ALLOWED.test(mime)) throw new HttpError(415, 'That file type isn’t supported. Use photos, PDFs, spreadsheets, Word documents, text or email files.')
  const meta = Meta.safeParse({ ref: form.get('ref'), jobRef: form.get('jobRef'), key: form.get('key'), type: form.get('type'), date: form.get('date') })
  if (!meta.success) throw new HttpError(422, 'Missing record details')

  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!contentMatches(mime, bytes)) throw new HttpError(415, 'The file’s contents don’t match its type. Re-save it and try again.', 'content_mismatch')

  const job = await db.job.findUnique({ where: { organisationId_ref: { organisationId: user.organisationId, ref: meta.data.jobRef } }, select: { id: true } })
  if (!job) throw new HttpError(404, 'Job not found')
  const name = safeFileName(file.name)
  const size = file.size > 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`
  // An upload only fills the record row whose server-made upload key it carries (the key the save returned when it
  // created that row), in the same job and number, while the row still has no file (UNI-3904). It never creates a
  // row. A record number can be freed by a delete and taken again by another tab; the key never is, so a stale
  // upload can neither revive a deleted record nor fill a new one under the same number. A stored file is never
  // overwritten. The write carries the condition, so two uploads at the same moment cannot both win.
  const data = { jobRef: meta.data.jobRef, name, type: meta.data.type, date: meta.data.date, size, mime, fileSize: file.size, fileData: bytes }
  const where = { organisationId: user.organisationId, ref: meta.data.ref }
  const filled = await db.record.updateMany({ where: { ...where, id: meta.data.key, jobRef: meta.data.jobRef, fileSize: null }, data })
  if (filled.count === 0) {
    const row = await db.record.findFirst({ where: { id: meta.data.key, organisationId: user.organisationId }, select: { ref: true, jobRef: true, fileSize: true } })
    if (!row || row.ref !== meta.data.ref) throw new HttpError(409, 'This record is not saved yet, or it was removed.', 'record_missing')
    if (row.jobRef !== meta.data.jobRef) throw new HttpError(409, 'This record belongs to a different job.', 'record_mismatch')
    throw new HttpError(409, 'A file is already stored for this record. Add the new file as a new record.', 'record_has_file')
  }
  await audit('file.uploaded', { request, organisationId: user.organisationId, userId: user.id, meta: { ref: meta.data.ref, jobRef: meta.data.jobRef, name, mime, bytes: file.size } })
  return NextResponse.json({ ok: true, fileUrl: `/api/files/${encodeURIComponent(meta.data.ref)}` }, { status: 201 })
})
