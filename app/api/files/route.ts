// Upload one evidence file. Creates or updates the record and stores the file with it.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { audit } from '@/lib/server/audit'
import { env } from '@/lib/server/env'
import { assertSameOrigin, handle, HttpError, rateLimit, requireUser } from '@/lib/server/http'
import { contentMatches, safeFileName } from '@/lib/server/sniff'

export const runtime = 'nodejs'

const ALLOWED = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf|text\/(plain|csv)|application\/(vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document)|vnd\.ms-excel|msword)|message\/rfc822|application\/vnd\.ms-outlook)$/
const Ref = z.string().regex(/^[A-Za-z0-9._-]{1,40}$/)
const Meta = z.object({ ref: Ref, jobRef: Ref, type: z.string().trim().min(1).max(80), date: z.string().trim().max(60) })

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
  const meta = Meta.safeParse({ ref: form.get('ref'), jobRef: form.get('jobRef'), type: form.get('type'), date: form.get('date') })
  if (!meta.success) throw new HttpError(422, 'Missing record details')

  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!contentMatches(mime, bytes)) throw new HttpError(415, 'The file’s contents don’t match its type. Re-save it and try again.', 'content_mismatch')

  const job = await db.job.findUnique({ where: { organisationId_ref: { organisationId: user.organisationId, ref: meta.data.jobRef } }, select: { id: true } })
  if (!job) throw new HttpError(404, 'Job not found')
  const name = safeFileName(file.name)
  const size = file.size > 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`
  const data = { jobRef: meta.data.jobRef, name, type: meta.data.type, date: meta.data.date, size, mime, fileSize: file.size, fileData: bytes }
  await db.record.upsert({
    where: { organisationId_ref: { organisationId: user.organisationId, ref: meta.data.ref } },
    create: { organisationId: user.organisationId, ref: meta.data.ref, status: 'Needs review', ...data },
    update: data,
  })
  await audit('file.uploaded', { request, organisationId: user.organisationId, userId: user.id, meta: { ref: meta.data.ref, jobRef: meta.data.jobRef, name, mime, bytes: file.size } })
  return NextResponse.json({ ok: true, fileUrl: `/api/files/${encodeURIComponent(meta.data.ref)}` }, { status: 201 })
})
