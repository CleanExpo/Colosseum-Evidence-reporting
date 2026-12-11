// Records an export. A clean (watermark-free) export spends one credit, checked and taken in the same transaction.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { audit } from '@/lib/server/audit'
import { assertSameOrigin, handle, HttpError, readJson, requireUser } from '@/lib/server/http'
import { billingState } from '@/lib/server/workspace'

export const runtime = 'nodejs'

const Body = z.object({ jobRef: z.string().regex(/^[A-Za-z0-9._-]{1,40}$/), mode: z.enum(['professional', 'free']) })

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  const { jobRef, mode } = await readJson(request, Body)
  const organisationId = user.organisationId
  const job = await db.job.findUnique({ where: { organisationId_ref: { organisationId, ref: jobRef } }, select: { name: true } })
  if (!job) throw new HttpError(404, 'Job not found')
  const ref = await db.$transaction(async tx => {
    if (mode === 'professional') {
      const taken = await tx.organisation.updateMany({ where: { id: organisationId, credits: { gte: 1 } }, data: { credits: { decrement: 1 } } })
      if (taken.count === 0) throw new HttpError(402, 'No report credits left. Pricing is not yet open for purchase.', 'no_credits')
      await tx.creditLedger.create({ data: { organisationId, kind: 'export', label: `Report export · ${job.name}`, credits: -1 } })
    }
    const count = await tx.reportExport.count({ where: { organisationId } })
    const ref = `RPT-${String(count + 1).padStart(3, '0')}`
    await tx.reportExport.create({ data: { organisationId, ref, jobRef, jobName: job.name, mode, createdById: user.id } })
    return ref
  })
  await audit('report.exported', { request, organisationId, userId: user.id, meta: { ref, jobRef, mode } })
  return NextResponse.json({ ok: true, billing: await billingState(organisationId) })
})
