// Event chronology (UNI-3607). Places every record (sample, reading, photo, work record, document)
// against the job's incident date, notification date and work start and finish, and lists sequence
// problems as known unknowns. It describes order only. It never says what caused anything, never
// decides whether mould is old or new, and is never a health, safety or remediation finding.
import { recordedDay, time, type IntegrityJob, type Sample } from './sample'
import type { KnownUnknownKind } from './checks'

export const CHRONOLOGY_NOTICE = 'This timeline places each record against the job\'s recorded dates. It shows order only. It does not say what caused anything, and it is not a health, safety or remediation finding.'

export type RecordKind = 'sample' | 'reading' | 'photo' | 'work' | 'document'

export type ChronologyRecord = {
  id: string
  kind: RecordKind
  label: string
  /** ISO 8601 with offset, or YYYY-MM-DD, as recorded. Missing means undated. */
  at?: string
  /** Samples only: the phase the record itself states. */
  statedPhase?: Sample['phase']
}

export type TimelineClass = 'pre-incident' | 'post-incident-pre-works' | 'during-works' | 'post-works' | 'undated' | 'cannot-place'

export const CHRONOLOGY_CODES = [
  'JOB_DATE_NOT_RECORDED',
  'JOB_DATES_OUT_OF_ORDER',
  'RECORD_UNDATED',
  'RECORD_CANNOT_BE_PLACED',
  'EVIDENCE_BEFORE_INCIDENT',
  'NO_SAMPLE_BEFORE_WORKS',
  'AFTER_WORKS_SAMPLE_BEFORE_WORKS_FINISHED',
  'AFTER_WORKS_SAMPLE_WORKS_END_NOT_RECORDED',
] as const
export type ChronologyCode = (typeof CHRONOLOGY_CODES)[number]

export type ChronologyKnownUnknown = {
  code: ChronologyCode
  /** The record the fact is about, or "job" for a fact about the job's own dates. */
  recordId: string
  kind: KnownUnknownKind
  fact: string
  knownKnownId: string
}

export type TimelineEntry = {
  recordId: string
  kind: RecordKind
  label: string
  at: string | null
  day: string | null
  class: TimelineClass
  /** Why a record could not be placed, when class is cannot-place. */
  reason?: string
}

export type Timeline = {
  jobRef: string
  notice: string
  anchors: Array<{ name: 'incident' | 'notification' | 'works-start' | 'works-complete'; at: string | null }>
  entries: TimelineEntry[]
  counts: Record<TimelineClass, number>
  knownUnknowns: ChronologyKnownUnknown[]
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const dayOf = (s?: string) => (s && !Number.isNaN(Date.parse(s.length === 10 ? `${s}T00:00:00Z` : s)) ? recordedDay(s) : null)
/** An instant for ordering. A bare date counts as the start of that day as written. */
const instant = (s?: string) => (s ? (isDay(s) ? Date.parse(`${s}T00:00:00Z`) : time(s)) : NaN)

const CLASS_ORDER: TimelineClass[] = ['pre-incident', 'post-incident-pre-works', 'during-works', 'post-works', 'cannot-place', 'undated']

export function samplesToRecords(samples: Sample[]): ChronologyRecord[] {
  return samples.map(s => ({ id: s.id, kind: 'sample', label: `${s.setting} ${s.type} sample, ${s.location}`, at: s.collectedAt || undefined, statedPhase: s.phase }))
}

function place(job: IntegrityJob, r: ChronologyRecord): { cls: TimelineClass; reason?: string } {
  const day = dayOf(r.at)
  if (!r.at || day == null) return { cls: 'undated' }
  // Compare whole days with the incident date, so a time-zone offset never moves a record across it.
  if (job.incidentDate && day < job.incidentDate) return { cls: 'pre-incident' }
  const at = instant(r.at)
  const start = instant(job.remediationStart)
  const done = instant(job.worksCompleteAt)
  if (Number.isNaN(start)) return { cls: 'cannot-place', reason: 'the job has no recorded work start' }
  if (isDay(r.at) && day === dayOf(job.remediationStart)) return { cls: 'cannot-place', reason: 'the record has a date but no time, and falls on the day work started' }
  if (at < start) return job.incidentDate ? { cls: 'post-incident-pre-works' } : { cls: 'cannot-place', reason: 'the job has no recorded incident date' }
  if (Number.isNaN(done)) return { cls: 'cannot-place', reason: 'the job has no recorded work completion' }
  if (isDay(r.at) && day === dayOf(job.worksCompleteAt)) return { cls: 'cannot-place', reason: 'the record has a date but no time, and falls on the day work finished' }
  return at < done ? { cls: 'during-works' } : { cls: 'post-works' }
}

export function buildChronology(job: IntegrityJob, records: ChronologyRecord[]): Timeline {
  const ku: ChronologyKnownUnknown[] = []
  const add = (code: ChronologyCode, recordId: string, kind: KnownUnknownKind, fact: string, knownKnownId: string) => ku.push({ code, recordId, kind, fact, knownKnownId })

  // The job's own dates.
  const named: Array<[keyof IntegrityJob, string]> = [['incidentDate', 'incident date'], ['remediationStart', 'work start'], ['worksCompleteAt', 'work completion']]
  for (const [field, name] of named) if (!job[field]) add('JOB_DATE_NOT_RECORDED', 'job', 'not-recorded', `The job has no recorded ${name}, so records cannot all be placed against it.`, 'KK-CHRONOLOGY-ANCHORS')
  const incidentT = instant(job.incidentDate), startT = instant(job.remediationStart), doneT = instant(job.worksCompleteAt), noticeT = instant(job.notificationDate)
  if (!Number.isNaN(incidentT) && !Number.isNaN(startT) && dayOf(job.remediationStart)! < job.incidentDate!) add('JOB_DATES_OUT_OF_ORDER', 'job', 'needs-explanation', `The recorded work start (${dayOf(job.remediationStart)}) is before the recorded incident date (${job.incidentDate}).`, 'KK-CHRONOLOGY-ANCHORS')
  if (!Number.isNaN(startT) && !Number.isNaN(doneT) && doneT < startT) add('JOB_DATES_OUT_OF_ORDER', 'job', 'needs-explanation', 'The recorded work completion is before the recorded work start.', 'KK-CHRONOLOGY-ANCHORS')
  if (!Number.isNaN(incidentT) && !Number.isNaN(noticeT) && dayOf(job.notificationDate)! < job.incidentDate!) add('JOB_DATES_OUT_OF_ORDER', 'job', 'needs-explanation', `The recorded notification date (${dayOf(job.notificationDate)}) is before the recorded incident date (${job.incidentDate}).`, 'KK-CHRONOLOGY-ANCHORS')

  const entries: TimelineEntry[] = []
  for (const r of [...records].sort((a, b) => a.id.localeCompare(b.id))) {
    const { cls, reason } = place(job, r)
    const day = dayOf(r.at)
    entries.push({ recordId: r.id, kind: r.kind, label: r.label, at: r.at ?? null, day, class: cls, ...(reason ? { reason } : {}) })
    if (cls === 'undated') add('RECORD_UNDATED', r.id, 'not-recorded', `${r.label} has no recorded date, so it cannot be placed on the timeline.`, 'KK-CHRONOLOGY-ANCHORS')
    if (cls === 'cannot-place') add('RECORD_CANNOT_BE_PLACED', r.id, 'cannot-verify', `${r.label} is dated ${day}, but it cannot be placed because ${reason}.`, 'KK-CHRONOLOGY-ANCHORS')
    if (cls === 'pre-incident') add('EVIDENCE_BEFORE_INCIDENT', r.id, 'needs-explanation', `${r.label} is dated ${day}, before the recorded incident date (${job.incidentDate}). It may relate to an earlier event.`, 'KK-INCIDENT-WINDOW')
    if (r.kind === 'sample' && r.statedPhase === 'after' && day != null) {
      if (Number.isNaN(doneT)) add('AFTER_WORKS_SAMPLE_WORKS_END_NOT_RECORDED', r.id, 'cannot-verify', `${r.label} is labelled as taken after the works, but the job has no recorded work completion, so this cannot be checked.`, 'KK-PHASE-TIMING')
      else if (cls === 'pre-incident' || cls === 'post-incident-pre-works' || cls === 'during-works') add('AFTER_WORKS_SAMPLE_BEFORE_WORKS_FINISHED', r.id, 'needs-explanation', `${r.label} is labelled as taken after the works, but it is dated before the recorded work completion.`, 'KK-PHASE-TIMING')
    }
  }

  // A before-and-after comparison needs at least one sample from before work started.
  const samples = entries.filter(e => e.kind === 'sample')
  if (!Number.isNaN(startT) && samples.length && !samples.some(e => e.class === 'pre-incident' || e.class === 'post-incident-pre-works')) {
    add('NO_SAMPLE_BEFORE_WORKS', 'job', 'not-recorded', 'No sample is recorded from before work started, so there is no baseline to compare later samples with.', 'KK-BASELINE')
  }

  entries.sort((a, b) => {
    const ca = CLASS_ORDER.indexOf(a.class), cb = CLASS_ORDER.indexOf(b.class)
    const unplaced = (c: TimelineClass) => c === 'undated' || c === 'cannot-place'
    if (unplaced(a.class) || unplaced(b.class)) return ca - cb || a.recordId.localeCompare(b.recordId)
    const ta = instant(a.at ?? undefined), tb = instant(b.at ?? undefined)
    return ta - tb || a.recordId.localeCompare(b.recordId)
  })
  const counts = Object.fromEntries(CLASS_ORDER.map(c => [c, entries.filter(e => e.class === c).length])) as Record<TimelineClass, number>
  return {
    jobRef: job.ref,
    notice: CHRONOLOGY_NOTICE,
    anchors: [
      { name: 'incident', at: job.incidentDate ?? null },
      { name: 'notification', at: job.notificationDate ?? null },
      { name: 'works-start', at: job.remediationStart ?? null },
      { name: 'works-complete', at: job.worksCompleteAt ?? null },
    ],
    entries,
    counts,
    knownUnknowns: ku,
  }
}

const CLASS_HEADINGS: Record<TimelineClass, string> = {
  'pre-incident': 'Dated before the recorded incident',
  'post-incident-pre-works': 'After the incident, before work started',
  'during-works': 'While work was under way',
  'post-works': 'After work was recorded as complete',
  'cannot-place': 'Dated, but cannot be placed',
  undated: 'No date recorded',
}

/** Plain-English rendering of the timeline. Order and facts only. */
export function renderChronology(t: Timeline): string {
  const lines = [t.notice, '', `Job ${t.jobRef}.`]
  for (const a of t.anchors) lines.push(`${a.name === 'incident' ? 'Incident' : a.name === 'notification' ? 'Notification' : a.name === 'works-start' ? 'Work started' : 'Work completed'}: ${a.at ?? 'not recorded'}.`)
  for (const c of CLASS_ORDER) {
    const es = t.entries.filter(e => e.class === c)
    if (!es.length) continue
    lines.push('', `${CLASS_HEADINGS[c]} (${es.length}):`)
    for (const e of es) lines.push(`- ${e.day ?? 'no date'}: ${e.label}${e.reason ? ` (${e.reason})` : ''}`)
  }
  if (t.knownUnknowns.length) {
    lines.push('', 'What the timeline cannot show or needs explained:')
    for (const k of t.knownUnknowns) lines.push(`- ${k.fact}`)
  }
  return lines.join('\n')
}
