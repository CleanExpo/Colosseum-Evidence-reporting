// The fictional training job every new workspace starts with. Shared by sign-up and `pnpm db:seed`.
import { initialFindings, initialJobs, initialRecords } from '@/lib/demo-data'
import type { Prisma } from '@/lib/generated/prisma/client'

export async function seedSample(tx: Prisma.TransactionClient, organisationId: string) {
  await tx.job.createMany({ data: initialJobs.map(j => ({ organisationId, ref: j.id, name: j.name, address: j.address, client: j.client, incidentDate: j.incidentDate, assigned: j.assigned, description: j.description, status: j.status, updatedLabel: j.updated, isSample: true })) })
  await tx.record.createMany({ data: initialRecords.map(r => ({ organisationId, ref: r.id, jobRef: r.jobId, name: r.name, type: r.type, date: r.date, size: r.size, status: r.status, excerpt: r.excerpt ?? null, event: r.event ?? undefined })) })
  await tx.finding.createMany({ data: initialFindings.map(f => ({ organisationId, ref: f.id, jobRef: f.jobId, title: f.title, body: f.body, status: f.status, support: f.support, conflict: f.conflict, gap: f.gap, question: f.question, holder: f.holder })) })
  await tx.organisation.update({ where: { id: organisationId }, data: { selectedJobRef: initialJobs[0].id } })
}
