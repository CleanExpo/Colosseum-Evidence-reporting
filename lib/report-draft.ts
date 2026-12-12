// Narrative parts of the report: executive summary, key observations and next steps.
// Drafted by the configured AI provider when a key is set on the server, otherwise built from the job data.
// Either way the draft is a starting point the reviewer edits and signs off.

import { recordTime, type Finding, type Job, type RecordItem } from '@/lib/demo-data'

export type DraftObservation = { text: string; refs: string[] }
export type DraftStep = { action: string; holder: string; priority: 'High' | 'Medium' | 'Low'; refs: string[] }

export type ReportDraft = {
  executiveSummary: string
  keyObservations: DraftObservation[]
  nextSteps: DraftStep[]
  source: 'ai' | 'template'
  model?: string
  generatedAt: string
}

export type DraftRequest = {
  job: Pick<Job, 'id' | 'name' | 'address' | 'client' | 'incidentDate' | 'description'>
  records: Pick<RecordItem, 'id' | 'name' | 'type' | 'date' | 'status' | 'excerpt'>[]
  findings: Pick<Finding, 'id' | 'title' | 'body' | 'status' | 'support' | 'conflict' | 'gap' | 'question' | 'holder'>[]
  organisation?: string
}

// The printed report's gaps section. The summary refers to it by this title, never by a number: the report
// renumbers its sections when a job has no sampling records (UNI-3911).
export const GAPS_SECTION_TITLE = 'Information gaps and next steps'

export const refId = (reference: string) => reference.split(' · ')[0].trim()

const stamp = () => new Date().toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' })

export function toDraftRequest(job: Job, records: RecordItem[], findings: Finding[], organisation?: string): DraftRequest {
  return {
    job: { id: job.id, name: job.name, address: job.address, client: job.client, incidentDate: job.incidentDate, description: job.description },
    records: records.map(r => ({ id: r.id, name: r.name, type: r.type, date: r.date, status: r.status, excerpt: r.excerpt?.slice(0, 600) })),
    findings: findings.map(f => ({ id: f.id, title: f.title, body: f.body, status: f.status, support: f.support, conflict: f.conflict, gap: f.gap, question: f.question, holder: f.holder })),
    organisation,
  }
}

// A plain, factual draft built only from what's in the job. Used when no AI key is set.
export function templateDraft(req: DraftRequest): ReportDraft {
  const { job, records, findings } = req
  const dated = records.filter(r => recordTime(r.date) !== -Infinity).sort((a, b) => recordTime(a.date) - recordTime(b.date))
  const first = dated[0]?.date.split(' · ')[0]
  const last = dated[dated.length - 1]?.date.split(' · ')[0]
  const types = Array.from(new Set(records.map(r => r.type.toLowerCase())))
  const verified = findings.filter(f => f.status === 'Verified against source').length
  const conflicts = findings.filter(f => f.conflict.length).length
  const gaps = findings.filter(f => f.gap.trim())
  const undated = records.length - dated.length

  const p1 = `This report organises ${records.length} record${records.length === 1 ? '' : 's'} received for ${job.name}, ${job.address}, following the incident reported on ${job.incidentDate}. The records include ${types.slice(0, 4).join(', ')}${types.length > 4 ? ' and other material' : ''}${first && last ? (first === last ? `, dated ${first}` : `, dated between ${first} and ${last}`) : ''}.`
  const p2 = findings.length
    ? `${findings.length} finding${findings.length === 1 ? ' has' : 's have'} been recorded against the source material. ${verified} ${verified === 1 ? 'is' : 'are'} verified against source, and ${conflicts} ${conflicts === 1 ? 'has' : 'have'} at least one record that cuts against ${conflicts === 1 ? 'it' : 'them'}. Each finding below lists the records that support it and the records that do not.`
    : 'No findings have been recorded against the source material yet.'
  const p3 = gaps.length
    ? `${gaps.length} information gap${gaps.length === 1 ? ' remains' : 's remain'} open. The “${GAPS_SECTION_TITLE}” section sets out the question that would close each gap and who is likely to hold the record.${undated ? ` ${undated} record${undated === 1 ? ' has' : 's have'} no date and ${undated === 1 ? 'is' : 'are'} not placed on the chronology.` : ''}`
    : 'No information gaps are currently recorded.'

  const keyObservations: DraftObservation[] = findings.slice(0, 6).map(f => ({ text: `${f.title}. ${f.status === 'Verified against source' ? 'Verified against the source record.' : `Status: ${f.status.toLowerCase()}.`}${f.conflict.length ? ' At least one record cuts against this.' : ''}`, refs: f.support.map(refId) }))
  const nextSteps: DraftStep[] = gaps.map(f => ({ action: f.question || f.gap, holder: f.holder || 'To be confirmed', priority: f.conflict.length || f.status === 'Conflicting evidence' ? 'High' : f.status === 'Verified against source' ? 'Low' : 'Medium', refs: [...f.support, ...f.conflict].map(refId) }))

  return { executiveSummary: [p1, p2, p3].join('\n\n'), keyObservations, nextSteps, source: 'template', generatedAt: stamp() }
}

// Keep only references to records that exist, so a draft can never cite something that isn't in the job.
export function sanitiseDraft(draft: Omit<ReportDraft, 'source' | 'generatedAt'>, req: DraftRequest): Omit<ReportDraft, 'source' | 'generatedAt'> {
  const ids = new Set(req.records.map(r => r.id))
  const clean = (refs: unknown) => Array.isArray(refs) ? Array.from(new Set(refs.map(String).map(refId).filter(id => ids.has(id)))) : []
  const prio = (p: unknown): DraftStep['priority'] => p === 'High' || p === 'Low' ? p : 'Medium'
  return {
    executiveSummary: String(draft.executiveSummary ?? '').slice(0, 4000),
    keyObservations: (draft.keyObservations ?? []).slice(0, 8).map(o => ({ text: String(o.text ?? '').slice(0, 600), refs: clean(o.refs) })).filter(o => o.text),
    nextSteps: (draft.nextSteps ?? []).slice(0, 10).map(s => ({ action: String(s.action ?? '').slice(0, 400), holder: String(s.holder ?? 'To be confirmed').slice(0, 120), priority: prio(s.priority), refs: clean(s.refs) })).filter(s => s.action),
  }
}
