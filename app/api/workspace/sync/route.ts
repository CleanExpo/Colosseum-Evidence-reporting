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
// Jobs, records and findings are numbered by the browser, so two tabs can pick the same new id (UNI-3904). New items come in
// `create`, which never overwrites a saved row; `update` holds items this tab already saved. Strict, so a tab that
// still sends the old `upsert` list gets a 422 instead of having its changes dropped without a word.
const owned = <T extends z.ZodType, I extends z.ZodType>(item: T, id: I) => z.object({ create: z.array(item).max(500).default([]), update: z.array(item).max(500).default([]), remove: z.array(id).max(500).default([]) }).strict().optional()

const Body = z.object({
  jobs: owned(Job, JobId),
  records: owned(Record, RecordId),
  findings: owned(Finding, FindingId),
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
  // Each record row this save creates gets its server-made id back as an upload key (UNI-3904). A record number can
  // be freed by a delete and taken again by another tab; the key never is, so an upload carrying it can only fill
  // the row it was made for.
  const uploadKeys: { [ref: string]: string } = {}
  try {
    await db.$transaction(async tx => {
      if (body.findings?.remove.length) await tx.finding.deleteMany({ where: { organisationId, ref: { in: body.findings.remove } } })
      if (body.records?.remove.length) await tx.record.deleteMany({ where: { organisationId, ref: { in: body.records.remove } } })
      if (body.jobs?.remove.length) await tx.job.deleteMany({ where: { organisationId, ref: { in: body.jobs.remove } } })
      const jobData = (j: z.infer<typeof Job>) => ({ name: j.name, address: j.address, client: j.client, incidentDate: j.incidentDate, assigned: j.assigned, description: j.description, status: j.status, updatedLabel: j.updated })
      for (const j of body.jobs?.create ?? []) await tx.job.create({ data: { organisationId, ref: j.id, ...jobData(j) } })
      for (const j of body.jobs?.update ?? []) {
        const done = await tx.job.updateMany({ where: { organisationId, ref: j.id }, data: jobData(j) })
        if (done.count === 0) await tx.job.create({ data: { organisationId, ref: j.id, ...jobData(j) } })
      }
      const recordData = (r: z.infer<typeof Record>) => ({ jobRef: r.jobId, name: r.name, type: r.type, date: r.date, size: r.size, status: r.status, excerpt: r.excerpt ?? null, event: r.event ?? undefined, mime: r.mime ?? null })
      for (const r of body.records?.create ?? []) uploadKeys[r.id] = (await tx.record.create({ data: { organisationId, ref: r.id, ...recordData(r) }, select: { id: true } })).id
      for (const r of body.records?.update ?? []) {
        const done = await tx.record.updateMany({ where: { organisationId, ref: r.id }, data: recordData(r) })
        if (done.count === 0) uploadKeys[r.id] = (await tx.record.create({ data: { organisationId, ref: r.id, ...recordData(r) }, select: { id: true } })).id
      }
      const findingData = (f: z.infer<typeof Finding>) => ({ jobRef: f.jobId, title: f.title, body: f.body, status: f.status, support: f.support, conflict: f.conflict, gap: f.gap, question: f.question, holder: f.holder })
      for (const f of body.findings?.create ?? []) await tx.finding.create({ data: { organisationId, ref: f.id, ...findingData(f) } })
      for (const f of body.findings?.update ?? []) {
        const done = await tx.finding.updateMany({ where: { organisationId, ref: f.id }, data: findingData(f) })
        if (done.count === 0) await tx.finding.create({ data: { organisationId, ref: f.id, ...findingData(f) } })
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
    // A unique-key clash: another tab already saved a job, record or finding with one of these new ids. Nothing in this request
    // was written (one transaction). The ids the organisation holds go back so the tab can pick free numbers.
    if ((error as { code?: string }).code === 'P2002') {
      const [jobs, findings, records] = await Promise.all([
        db.job.findMany({ where: { organisationId }, select: { ref: true } }),
        db.finding.findMany({ where: { organisationId }, select: { ref: true } }),
        db.record.findMany({ where: { organisationId }, select: { ref: true } }),
      ])
      return NextResponse.json({ error: 'Another tab already saved an item with this number. It will be saved under a new number.', code: 'id_taken', held: { jobs: jobs.map(j => j.ref), findings: findings.map(f => f.ref), records: records.map(r => r.ref) } }, { status: 409 })
    }
    throw error
  }
  return NextResponse.json({ ok: true, savedAt: new Date().toISOString(), uploadKeys })
})
