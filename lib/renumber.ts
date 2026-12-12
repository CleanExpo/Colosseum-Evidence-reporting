// UNI-3904: when the server refuses a save because another tab already holds an id (409 id_taken), the browser gives
// its own unsaved new jobs and findings fresh numbers above everything the organisation holds, and rewrites every
// place that points at them. Items this tab already saved keep their ids.
import { findingId, idNumber, nextJobId } from '@/lib/ids'

export type Held = { jobs: string[]; findings: string[] }
type Shape = {
  jobs: { id: string }[]
  records: { jobId: string }[]
  findings: { id: string; jobId: string }[]
  selectedJobId: string
  reviewed: Record<string, string[]>
  requested: string[]
}

const yearOf = (id: string) => Number(/^CL-(\d{4})-/.exec(id)?.[1] ?? new Date().getFullYear())

export function renumberTaken<S extends Shape>(s: S, saved: { jobs: Set<string>; findings: Set<string> }, held: Held): S {
  return renumberTakenWithMap(s, saved, held).store
}

// Same, and says which numbers moved, so open edit windows can follow their item (UNI-3904).
export function renumberTakenWithMap<S extends Shape>(s: S, saved: { jobs: Set<string>; findings: Set<string> }, held: Held): { store: S; jobs: Record<string, string>; findings: Record<string, string> } {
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
  const jobs = Object.fromEntries(jobMap), findings = Object.fromEntries(findingMap)
  if (!jobMap.size && !findingMap.size) return { store: s, jobs, findings }
  const job = (id: string) => jobMap.get(id) ?? id
  const fid = (id: string) => findingMap.get(id) ?? id
  return { jobs, findings, store: {
    ...s,
    jobs: s.jobs.map(j => ({ ...j, id: job(j.id) })),
    records: s.records.map(r => ({ ...r, jobId: job(r.jobId) })),
    findings: s.findings.map(f => ({ ...f, id: fid(f.id), jobId: job(f.jobId) })),
    selectedJobId: job(s.selectedJobId),
    reviewed: Object.fromEntries(Object.entries(s.reviewed).map(([k, v]) => [job(k), v])),
    requested: s.requested.map(fid),
  } }
}
