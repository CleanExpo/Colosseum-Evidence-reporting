import 'server-only'
import { db } from '@/lib/server/db'
import { type Finding, type Job, type LedgerEntry, type Profile, type RecordItem, type ReportExport } from '@/lib/demo-data'

export const stamp = (d: Date) => `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Australia/Brisbane' })} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Australia/Brisbane' })}`

export type BillingState = { credits: number; ledger: LedgerEntry[]; exports: ReportExport[]; addons: string[] }

export async function billingState(organisationId: string): Promise<BillingState> {
  const [org, ledger, exports] = await Promise.all([
    db.organisation.findUniqueOrThrow({ where: { id: organisationId }, select: { credits: true, addons: true } }),
    db.creditLedger.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' }, take: 200 }),
    db.reportExport.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' }, take: 200 }),
  ])
  return {
    credits: org.credits,
    addons: org.addons,
    ledger: ledger.map(l => ({ id: l.id, date: stamp(l.createdAt), kind: l.kind, label: l.label, credits: l.credits, amount: l.amountCents != null ? l.amountCents / 100 : undefined })),
    exports: exports.map(e => ({ id: e.ref, jobId: e.jobRef, jobName: e.jobName, date: stamp(e.createdAt), mode: e.mode })),
  }
}

export async function loadWorkspace(user: { id: string; name: string; jobTitle: string; email: string; organisationId: string }) {
  const organisationId = user.organisationId
  const [org, jobs, records, findings, billing] = await Promise.all([
    db.organisation.findUniqueOrThrow({ where: { id: organisationId } }),
    db.job.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' } }),
    db.record.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' }, omit: { fileData: true } }),
    db.finding.findMany({ where: { organisationId }, orderBy: { ref: 'asc' } }),
    billingState(organisationId),
  ])
  const profile: Profile = { organization: org.name, name: user.name, role: user.jobTitle, state: org.state ?? undefined }
  return {
    user: { id: user.id, email: user.email, name: user.name },
    store: {
      jobs: jobs.map((j): Job => ({ id: j.ref, name: j.name, address: j.address, client: j.client, incidentDate: j.incidentDate, assigned: j.assigned, description: j.description, status: j.status, updated: j.updatedLabel })),
      records: records.map((r): RecordItem => ({ id: r.ref, jobId: r.jobRef, name: r.name, type: r.type, date: r.date, size: r.size, status: r.status, excerpt: r.excerpt ?? undefined, event: (r.event as RecordItem['event']) ?? undefined, mime: r.mime ?? undefined, fileUrl: r.fileSize ? `/api/files/${encodeURIComponent(r.ref)}` : undefined })),
      findings: findings.map((f): Finding => ({ id: f.ref, jobId: f.jobRef, title: f.title, body: f.body, status: f.status, support: f.support, conflict: f.conflict, gap: f.gap, question: f.question, holder: f.holder })),
      ...billing,
      profile,
      selectedJobId: org.selectedJobRef ?? jobs[0]?.ref ?? '',
      reviewed: (org.reviewed ?? {}) as Record<string, string[]>,
      requested: org.requested,
      onboarded: org.onboarded,
      checklistHidden: org.checklistHidden,
      workTypes: org.workTypes,
      progress: org.progress,
    },
  }
}

export { seedSample } from '@/lib/sample-seed'
