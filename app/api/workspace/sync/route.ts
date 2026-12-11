// Saves workspace content changes in one transaction.
// The browser sends only what changed. Credits, purchases and exports are never accepted here.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { FindingId, JobId, RecordId, RecordRef } from '@/lib/ids'
import { assertSameOrigin, handle, HttpError, readJson, requireUser } from '@/lib/server/http'

export const runtime = 'nodejs'

const s = (max: number) => z.string().max(max)
const Job = z.object({ id: JobId, name: s(160).min(1), address: s(240), client: s(160), incidentDate: s(40), assigned: s(120), description: s(4000), status: s(40), updated: s(60) })
const Event = z.object({ title: s(200), text: s(2000), tag: s(60) })
const Record = z.object({ id: RecordId, jobId: JobId, name: s(240).min(1), type: s(80), date: s(60), size: s(30), status: s(40), excerpt: s(8000).optional(), event: Event.optional(), mime: s(120).optional() })
const Finding = z.object({ id: FindingId, jobId: JobId, title: s(300).min(1), body: s(6000), status: s(60), support: z.array(RecordRef).max(60), conflict: z.array(RecordRef).max(60), gap: s(2000), question: s(2000), holder: s(240) })
const set = <T extends z.ZodType, I extends z.ZodType>(item: T, id: I) => z.object({ upsert: z.array(item).max(500).default([]), remove: z.array(id).max(500).default([]) }).optional()

const Body = z.object({
  jobs: set(Job, JobId),
  records: set(Record, RecordId),
  findings: set(Finding, FindingId),
  settings: z.object({
    selectedJobId: JobId.optional(),
    reviewed: z.record(JobId, z.array(s(80)).max(40)).optional(),
    requested: z.array(FindingId).max(500).optional(),
    onboarded: z.boolean().optional(),
    checklistHidden: z.boolean().optional(),
    workTypes: z.array(s(60)).max(20).optional(),
    progress: z.array(s(30)).max(20).optional(),
    state: s(3).optional(),
  }).optional(),
})

export const PUT = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  const body = await readJson(request, Body)
  const organisationId = user.organisationId
  try {
    await db.$transaction(async tx => {
      if (body.findings?.remove.length) await tx.finding.deleteMany({ where: { organisationId, ref: { in: body.findings.remove } } })
      if (body.records?.remove.length) await tx.record.deleteMany({ where: { organisationId, ref: { in: body.records.remove } } })
      if (body.jobs?.remove.length) await tx.job.deleteMany({ where: { organisationId, ref: { in: body.jobs.remove } } })
      for (const j of body.jobs?.upsert ?? []) {
        const data = { name: j.name, address: j.address, client: j.client, incidentDate: j.incidentDate, assigned: j.assigned, description: j.description, status: j.status, updatedLabel: j.updated }
        await tx.job.upsert({ where: { organisationId_ref: { organisationId, ref: j.id } }, create: { organisationId, ref: j.id, ...data }, update: data })
      }
      for (const r of body.records?.upsert ?? []) {
        const data = { jobRef: r.jobId, name: r.name, type: r.type, date: r.date, size: r.size, status: r.status, excerpt: r.excerpt ?? null, event: r.event ?? undefined, mime: r.mime ?? null }
        await tx.record.upsert({ where: { organisationId_ref: { organisationId, ref: r.id } }, create: { organisationId, ref: r.id, ...data }, update: data })
      }
      for (const f of body.findings?.upsert ?? []) {
        const data = { jobRef: f.jobId, title: f.title, body: f.body, status: f.status, support: f.support, conflict: f.conflict, gap: f.gap, question: f.question, holder: f.holder }
        await tx.finding.upsert({ where: { organisationId_ref: { organisationId, ref: f.id } }, create: { organisationId, ref: f.id, ...data }, update: data })
      }
      const st = body.settings
      if (st) await tx.organisation.update({ where: { id: organisationId }, data: {
        ...(st.selectedJobId !== undefined ? { selectedJobRef: st.selectedJobId } : {}),
        ...(st.reviewed ? { reviewed: st.reviewed } : {}),
        ...(st.requested ? { requested: st.requested } : {}),
        ...(st.onboarded !== undefined ? { onboarded: st.onboarded } : {}),
        ...(st.checklistHidden !== undefined ? { checklistHidden: st.checklistHidden } : {}),
        ...(st.workTypes ? { workTypes: st.workTypes } : {}),
        ...(st.progress ? { progress: st.progress } : {}),
        ...(st.state ? { state: st.state } : {}),
      } })
    })
  } catch (error) {
    if ((error as { code?: string }).code === 'P2003') throw new HttpError(422, 'A record or finding points to a job that does not exist', 'missing_job')
    throw error
  }
  return NextResponse.json({ ok: true, savedAt: new Date().toISOString() })
})
