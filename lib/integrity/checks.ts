// Integrity checks (UNI-3607). Each check reads recorded samples and returns "known unknowns": neutral
// facts about what is not recorded, cannot be verified, or is not comparable. A check never decides
// anything about the building, the work or the people; it only says what the record does and does not show.
import { isAirSample, recordedDay, time, type IntegrityJob, type Sample } from './sample'
import { countUncertainty } from './stats'

export const CHECK_CODES = [
  'NO_OUTDOOR_CONTROL',
  'SINGLE_SAMPLE_AT_LOCATION',
  'DURATION_OUTSIDE_METHOD_RANGE',
  'VOLUME_DOES_NOT_MATCH_FLOW_AND_TIME',
  'VOLUME_CANNOT_BE_VERIFIED',
  'NO_FLOW_CHECK',
  'CONDITIONS_NOT_RECORDED',
  'DISTURBANCE_RECORDED',
  'BELOW_FREEZING_FOR_METHOD',
  'CHAIN_OF_CUSTODY_GAP',
  'METHOD_ACCREDITATION_NOT_SHOWN',
  'PHASE_DOES_NOT_MATCH_JOB_DATES',
  'OUTSIDE_INCIDENT_WINDOW',
  'RAW_COUNT_EXTRAPOLATED',
  'LOW_COUNT_HIGH_UNCERTAINTY',
  'PHASES_NOT_COMPARABLE',
] as const

export type CheckCode = (typeof CHECK_CODES)[number]
export type KnownUnknownKind = 'not-recorded' | 'cannot-verify' | 'not-comparable' | 'needs-explanation'

export type KnownUnknown = {
  code: CheckCode
  sampleId: string
  location: string
  field: string
  kind: KnownUnknownKind
  fact: string
  knownKnownId: string
}

const DURATION_RANGES: Partial<Record<Sample['type'], { min: number; max: number; kk: string }>> = {
  'air-spore-trap': { min: 5, max: 15, kk: 'KK-SPORE-TRAP-DURATION' },
  'air-culturable-impaction': { min: 1, max: 10, kk: 'KK-IMPACTION-DURATION' },
}
const VOLUME_TOLERANCE = 0.05
const OVERLOAD_RAW = 500
const OVERLOAD_CONCENTRATION = 1_000_000
const LOW_RAW = 10
const NO_ACTIVITY = new Set(['', 'none', 'no', 'nil', 'nothing'])
const CONDITION_FIELDS = ['hvacOperating', 'doorsWindows', 'activityNearSampler', 'airFiltrationRunning'] as const

const pct = (x: number) => `${Math.round(x * 100)}%`

function expectedPhase(job: IntegrityJob, at: number): Sample['phase'] | null {
  const start = time(job.remediationStart)
  if (Number.isNaN(start) || Number.isNaN(at)) return null
  if (at < start) return 'before'
  const done = time(job.worksCompleteAt)
  if (Number.isNaN(done) || at < done) return 'during'
  return 'after'
}

export function runChecks(job: IntegrityJob, samples: Sample[]): KnownUnknown[] {
  const out: KnownUnknown[] = []
  for (const s of samples) {
    const add = (code: CheckCode, field: string, kind: KnownUnknownKind, fact: string, knownKnownId: string) =>
      out.push({ code, sampleId: s.id, location: s.location, field, kind, fact, knownKnownId })
    const air = isAirSample(s)
    const day = recordedDay(s.collectedAt)

    if (air && s.setting === 'indoor') {
      const control = samples.some(o => o.setting === 'outdoor' && o.type === s.type && recordedDay(o.collectedAt) === day)
      if (!control) add('NO_OUTDOOR_CONTROL', 'setting', 'not-comparable', `No outdoor sample by the same method (${s.type}) is recorded for ${day}, so this indoor sample has no same-day outdoor comparison.`, 'KK-OUTDOOR-CONTROL')
      const atLocation = samples.filter(o => o.setting === 'indoor' && o.location === s.location && o.type === s.type && recordedDay(o.collectedAt) === day)
      if (atLocation.length === 1) add('SINGLE_SAMPLE_AT_LOCATION', 'location', 'needs-explanation', `This is the only ${s.type} sample recorded at ${s.location} on ${day}.`, 'KK-SINGLE-SAMPLE')
    }

    const range = DURATION_RANGES[s.type]
    if (range && s.durationMin != null && (s.durationMin < range.min || s.durationMin > range.max)) {
      add('DURATION_OUTSIDE_METHOD_RANGE', 'durationMin', 'needs-explanation', `Sampling time is recorded as ${s.durationMin} minutes; the typical range for this method is ${range.min} to ${range.max} minutes.`, range.kk)
    }

    if (air) {
      if (s.flowLpm == null || s.durationMin == null) {
        const missing = [s.flowLpm == null ? 'flow rate' : '', s.durationMin == null ? 'sampling time' : ''].filter(Boolean).join(' and ')
        add('VOLUME_CANNOT_BE_VERIFIED', s.flowLpm == null ? 'flowLpm' : 'durationMin', 'cannot-verify', `The ${missing} is not recorded, so the sampled volume cannot be worked out from the record.`, 'KK-VOLUME-ARITHMETIC')
      } else if (s.volumeL != null) {
        const expected = s.flowLpm * s.durationMin
        if (expected > 0 && Math.abs(s.volumeL - expected) / expected > VOLUME_TOLERANCE) {
          add('VOLUME_DOES_NOT_MATCH_FLOW_AND_TIME', 'volumeL', 'needs-explanation', `The recorded volume is ${s.volumeL} L, but ${s.flowLpm} L/min for ${s.durationMin} minutes is ${expected} L.`, 'KK-VOLUME-ARITHMETIC')
        }
      }
      if (s.flowCheck?.pre == null || s.flowCheck?.post == null) {
        add('NO_FLOW_CHECK', 'flowCheck', 'not-recorded', 'A measured flow before and after sampling is not recorded.', 'KK-FLOW-CHECK')
      }
      const missingConditions = CONDITION_FIELDS.filter(f => s.conditions?.[f] == null)
      if (missingConditions.length) {
        add('CONDITIONS_NOT_RECORDED', missingConditions.join(','), 'not-recorded', `Conditions at sampling time not recorded: ${missingConditions.join(', ')}.`, 'KK-CONDITIONS')
      }
      const activity = s.conditions?.activityNearSampler
      if (activity != null && !NO_ACTIVITY.has(activity.trim().toLowerCase())) {
        add('DISTURBANCE_RECORDED', 'conditions.activityNearSampler', 'needs-explanation', `Activity near the sampler is recorded as "${activity}", which can change airborne counts and affects comparison with other samples.`, 'KK-DISTURBANCE')
      }
    }

    if (s.type === 'air-spore-trap' && s.conditions?.temperatureC != null && s.conditions.temperatureC < 0) {
      add('BELOW_FREEZING_FOR_METHOD', 'conditions.temperatureC', 'needs-explanation', `The temperature is recorded as ${s.conditions.temperatureC} °C; spore-trap sampling is not used below freezing.`, 'KK-FREEZING')
    }

    const c = s.chainOfCustody ?? {}
    const coc: string[] = []
    if (!c.collector) coc.push('collector not recorded')
    if (!c.relinquishedAt) coc.push('time handed over not recorded')
    if (!c.receivedByLab) coc.push('receiving laboratory not recorded')
    if (!c.receivedAt) coc.push('time received not recorded')
    const tCollect = time(s.collectedAt), tRel = time(c.relinquishedAt), tRec = time(c.receivedAt)
    if (!Number.isNaN(tRel) && !Number.isNaN(tCollect) && tRel < tCollect) coc.push('handed over before it was collected')
    if (!Number.isNaN(tRec) && !Number.isNaN(tRel) && tRec < tRel) coc.push('received before it was handed over')
    if (!Number.isNaN(tRec) && !Number.isNaN(tCollect) && tRec < tCollect) coc.push('received before it was collected')
    if (coc.length) add('CHAIN_OF_CUSTODY_GAP', 'chainOfCustody', 'cannot-verify', `The chain-of-custody record has gaps: ${coc.join('; ')}.`, 'KK-CUSTODY')

    if (s.lab?.methodAccredited !== 'yes') {
      const why = !s.lab ? 'No laboratory details are recorded' : s.lab.methodAccredited === 'no' ? 'The laboratory is recorded as not accredited for this method' : 'The record does not show whether the laboratory is accredited for this method'
      add('METHOD_ACCREDITATION_NOT_SHOWN', 'lab.methodAccredited', 'cannot-verify', `${why}.`, 'KK-ACCREDITATION')
    }

    const expected = expectedPhase(job, tCollect)
    if (s.phase === 'unlabelled') {
      add('PHASE_DOES_NOT_MATCH_JOB_DATES', 'phase', 'not-recorded', expected ? `The sample is not labelled before, during or after work; by the job's recorded work dates it was taken ${expected === 'during' ? 'during' : expected} work.` : 'The sample is not labelled before, during or after work, and the job has no recorded work start.', 'KK-PHASE-TIMING')
    } else if (expected && expected !== s.phase) {
      add('PHASE_DOES_NOT_MATCH_JOB_DATES', 'phase', 'needs-explanation', `The sample is labelled "${s.phase}" work, but by the job's recorded work dates it was taken ${expected} work.`, 'KK-PHASE-TIMING')
    }
    if (job.incidentDate && day < job.incidentDate) {
      add('OUTSIDE_INCIDENT_WINDOW', 'collectedAt', 'needs-explanation', `The sample was taken on ${day}, before the recorded incident date of ${job.incidentDate}.`, 'KK-INCIDENT-WINDOW')
    }

    const taxa = s.results?.taxa ?? []
    const overloaded = taxa.filter(t => (t.rawCount ?? 0) > OVERLOAD_RAW || (t.concentration ?? 0) > OVERLOAD_CONCENTRATION)
    if (overloaded.length) {
      add('RAW_COUNT_EXTRAPOLATED', 'results.taxa', 'needs-explanation', `High counts are recorded for ${overloaded.map(t => t.name).join(', ')}; counts at this level are likely to involve extrapolation by the laboratory.`, 'KK-RAW-OVERLOAD')
    }
    const low = taxa.filter(t => t.rawCount != null && t.rawCount > 0 && t.rawCount < LOW_RAW).sort((a, b) => (a.rawCount ?? 0) - (b.rawCount ?? 0))
    if (low.length) {
      const worst = low[0]
      add('LOW_COUNT_HIGH_UNCERTAINTY', 'results.taxa', 'needs-explanation', `Low raw counts are recorded for ${low.map(t => `${t.name} (${t.rawCount})`).join(', ')}; a raw count of ${worst.rawCount} carries a counting uncertainty of about ±${pct(countUncertainty(worst.rawCount) ?? 0)}.`, 'KK-COUNT-UNCERTAINTY')
    }

    if (s.phase !== 'unlabelled') {
      const others = samples.filter(o => o.id !== s.id && o.setting === s.setting && o.location === s.location && o.phase !== 'unlabelled' && o.phase !== s.phase)
      const diffs = new Set<string>()
      for (const o of others) {
        if (o.type !== s.type) diffs.add('method')
        if ((o.lab?.name ?? '') !== (s.lab?.name ?? '')) diffs.add('laboratory')
        if ((o.lab?.analysisMethod ?? '') !== (s.lab?.analysisMethod ?? '')) diffs.add('analysis method')
        if (o.volumeL != null && s.volumeL != null && Math.abs(o.volumeL - s.volumeL) / Math.max(o.volumeL, s.volumeL) > 0.2) diffs.add('sampled volume')
      }
      if (diffs.size) add('PHASES_NOT_COMPARABLE', 'type,lab,volumeL', 'not-comparable', `Samples at ${s.location} in other phases differ in ${[...diffs].join(', ')}, so their counts are not directly comparable with this one.`, 'KK-METHODS-NOT-INTERCHANGEABLE')
    }
  }
  return out.sort((a, b) => a.sampleId.localeCompare(b.sampleId) || CHECK_CODES.indexOf(a.code) - CHECK_CODES.indexOf(b.code))
}
