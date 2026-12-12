// UNI-3904: when the server refuses a save because another tab already holds an id (409 id_taken), the browser gives
// its own unsaved new jobs and findings fresh numbers above everything the organisation holds, and rewrites every
// place that points at them. Items this tab already saved keep their ids.
import { findingId, idNumber, nextJobId, recordId } from '@/lib/ids'

// records is optional so an answer from a server that predates record ownership still parses.
export type Held = { jobs: string[]; findings: string[]; records?: string[] }
type Shape = {
  jobs: { id: string }[]
  records: { id: string; jobId: string }[]
  findings: { id: string; jobId: string; support?: string[]; conflict?: string[] }[]
  selectedJobId: string
  reviewed: Record<string, string[]>
  requested: string[]
}

const yearOf = (id: string) => Number(/^CL-(\d{4})-/.exec(id)?.[1] ?? new Date().getFullYear())

type Saved = { jobs: Set<string>; findings: Set<string>; records?: Set<string> }

export function renumberTaken<S extends Shape>(s: S, saved: Saved, held: Held): S {
  return renumberTakenWithMap(s, saved, held).store
}

// Same, and says which numbers moved, so open edit windows can follow their item (UNI-3904).
// floor.records: the tab's record high-water mark, so a renumbered record never takes a number this tab used before.
export function renumberTakenWithMap<S extends Shape>(s: S, saved: Saved, held: Held, floor: { records?: number } = {}): { store: S; jobs: Record<string, string>; findings: Record<string, string>; records: Record<string, string> } {
  const takenJobs = new Set(held.jobs), takenFindings = new Set(held.findings)
  const jobPool = [...held.jobs, ...s.jobs.map(j => j.id)]
  const jobMap = new Map<string, string>()
  for (const j of s.jobs) {
    if (saved.jobs.has(j.id) || !takenJobs.has(j.id)) continue
    const fresh = nextJobId(jobPool, yearOf(j.id))
    jobPool.push(fresh)
    jobMap.set(j.id, fresh)
  }
  let top = Math.max(0, ...[...held.findings, ...s.findings.map(f => f.id)].map(idNumber))
  const findingMap = new Map<string, string>()
  for (const f of s.findings) {
    if (saved.findings.has(f.id) || !takenFindings.has(f.id)) continue
    findingMap.set(f.id, findingId(++top))
  }
  const heldRecords = held.records ?? [], takenRecords = new Set(heldRecords), savedRecords = saved.records ?? new Set<string>()
  let topRecord = Math.max(0, floor.records ?? 0, ...[...heldRecords, ...s.records.map(r => r.id)].map(idNumber))
  const recordMap = new Map<string, string>()
  for (const r of s.records) {
    if (savedRecords.has(r.id) || !takenRecords.has(r.id)) continue
    recordMap.set(r.id, recordId(++topRecord))
  }
  const jobs = Object.fromEntries(jobMap), findings = Object.fromEntries(findingMap), records = Object.fromEntries(recordMap)
  if (!jobMap.size && !findingMap.size && !recordMap.size) return { store: s, jobs, findings, records }
  const job = (id: string) => jobMap.get(id) ?? id
  const fid = (id: string) => findingMap.get(id) ?? id
  // A finding cites a record as "DOC-010" or "DOC-010 · page 2": move the number, keep the rest.
  const ref = (cite: string) => { const [head, ...rest] = cite.split(' · '); const to = recordMap.get(head.trim()); return to ? [to, ...rest].join(' · ') : cite }
  return { jobs, findings, records, store: {
    ...s,
    jobs: s.jobs.map(j => ({ ...j, id: job(j.id) })),
    records: s.records.map(r => ({ ...r, id: recordMap.get(r.id) ?? r.id, jobId: job(r.jobId) })),
    findings: s.findings.map(f => ({ ...f, id: fid(f.id), jobId: job(f.jobId), ...(f.support ? { support: f.support.map(ref) } : {}), ...(f.conflict ? { conflict: f.conflict.map(ref) } : {}) })),
    selectedJobId: job(s.selectedJobId),
    reviewed: Object.fromEntries(Object.entries(s.reviewed).map(([k, v]) => [job(k), v])),
    requested: s.requested.map(fid),
  } }
}
