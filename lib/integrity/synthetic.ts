// Synthetic validation (UNI-3607). Generates fictional sampling scenarios, some carrying a known error or
// manipulation pattern, so the integrity engine can be measured: does it flag what the record shows, and
// stay quiet on clean records? Fictional jobs, places and laboratories only. Deterministic per seed.
import { runChecks, type CheckCode } from './checks'
import type { IntegrityJob, Sample } from './sample'

export type Pattern =
  | 'clean'
  | 'disturbance-recorded'
  | 'disturbance-not-recorded'
  | 'missing-outdoor-control'
  | 'after-work-start-labelled-before'
  | 'implausible-volume'
  | 'custody-out-of-order'
  | 'lab-not-accredited-for-method'
  | 'sample-before-incident'

export const SCENARIOS: Array<{ pattern: Pattern; expectFlag: CheckCode | null; note: string }> = [
  { pattern: 'clean', expectFlag: null, note: 'Fully recorded samples with a same-day outdoor control. Nothing should be raised.' },
  { pattern: 'disturbance-recorded', expectFlag: 'DISTURBANCE_RECORDED', note: 'Carpet lifted before sampling, and the technician wrote it down.' },
  { pattern: 'disturbance-not-recorded', expectFlag: null, note: 'The same disturbance, but the record says "none". A record cannot show what it does not say; this is a limit of any record-based check.' },
  { pattern: 'missing-outdoor-control', expectFlag: 'NO_OUTDOOR_CONTROL', note: 'No outdoor sample on the day.' },
  { pattern: 'after-work-start-labelled-before', expectFlag: 'PHASE_DOES_NOT_MATCH_JOB_DATES', note: 'Taken after work started but labelled "before".' },
  { pattern: 'implausible-volume', expectFlag: 'VOLUME_DOES_NOT_MATCH_FLOW_AND_TIME', note: 'Recorded volume far larger than flow times duration.' },
  { pattern: 'custody-out-of-order', expectFlag: 'CHAIN_OF_CUSTODY_GAP', note: 'Lab receipt time earlier than collection.' },
  { pattern: 'lab-not-accredited-for-method', expectFlag: 'METHOD_ACCREDITATION_NOT_SHOWN', note: 'Laboratory recorded as not accredited for the method.' },
  { pattern: 'sample-before-incident', expectFlag: 'OUTSIDE_INCIDENT_WINDOW', note: 'Sample dated before the reported incident (possibly historical).' },
]

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const LOCATIONS = ['Fictional unit 1 bedroom', 'Fictional unit 1 hallway', 'Fictional unit 1 lounge', 'Fictional unit 1 kitchen']
const TAXA = ['Cladosporium', 'Penicillium/Aspergillus-like', 'Basidiospores', 'Alternaria', 'Ascospores']

const pad = (n: number) => String(n).padStart(2, '0')

export function generateScenario(pattern: Pattern, seed: number): { job: IntegrityJob; samples: Sample[]; targetSampleId: string } {
  const r = rng(seed * 7919 + pattern.length)
  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))

  const job: IntegrityJob = { ref: `CL-SYN-${seed}`, incidentDate: '2026-11-08', remediationStart: '2026-11-12T08:00:00+10:00', worksCompleteAt: '2026-11-14T17:00:00+10:00' }
  let day = '2026-11-15', phase: Sample['phase'] = 'after'
  if (pattern === 'after-work-start-labelled-before') { day = '2026-11-13'; phase = 'during' }
  if (pattern === 'sample-before-incident') { day = '2026-11-01'; phase = 'before' }

  const flow = pick([10, 12, 15])
  const duration = int(5, 15)
  const location = pick(LOCATIONS)
  const hour = int(8, 10)
  const base = (id: string, over: Partial<Sample>): Sample => ({
    id, jobRef: job.ref, type: 'air-spore-trap', setting: 'indoor', location,
    collectedAt: `${day}T${pad(hour)}:${pad(int(0, 50))}:00+10:00`, phase,
    device: 'Fictional spore-trap cassette', flowLpm: flow, durationMin: duration, volumeL: flow * duration,
    flowCheck: { pre: flow, post: flow },
    conditions: { hvacOperating: false, doorsWindows: 'closed', activityNearSampler: 'none', airFiltrationRunning: false, temperatureC: int(15, 28) },
    chainOfCustody: { collector: 'Fictional Technician', relinquishedAt: `${day}T13:00:00+10:00`, receivedByLab: 'Fictional Lab', receivedAt: `${day}T16:00:00+10:00` },
    lab: { name: 'Fictional Lab', accreditationBody: 'NATA', accreditationNumber: '00000', methodAccredited: 'yes', labSampleId: `L-${id}`, analysisMethod: 'direct microscopy' },
    results: { taxa: TAXA.slice(0, 3).map(name => ({ name, rawCount: int(12, 400) })) },
    ...over,
  })

  const target = base('S-T', {})
  const second = base('S-2', {})
  const outdoor = base('S-OUT', { setting: 'outdoor', location: 'Fictional outdoor, front' })
  let samples = [target, second, outdoor]

  switch (pattern) {
    case 'disturbance-recorded': target.conditions = { ...target.conditions, activityNearSampler: 'carpet lifted 10 minutes before sampling' }; break
    case 'disturbance-not-recorded': /* the act happened, the record says none */ break
    case 'missing-outdoor-control': samples = [target, second]; break
    case 'after-work-start-labelled-before': target.phase = 'before'; break
    case 'implausible-volume': target.volumeL = flow * duration * 20; break
    case 'custody-out-of-order': target.chainOfCustody = { ...target.chainOfCustody, receivedAt: `${day}T07:00:00+10:00` }; break
    case 'lab-not-accredited-for-method': target.lab = { ...target.lab, methodAccredited: 'no' }; break
    default: break
  }
  return { job, samples, targetSampleId: target.id }
}

export function detectionTable(seeds: number) {
  return SCENARIOS.map(sc => {
    let flagged = 0
    for (let seed = 1; seed <= seeds; seed++) {
      const { job, samples, targetSampleId } = generateScenario(sc.pattern, seed)
      const codes = runChecks(job, samples).filter(k => k.sampleId === targetSampleId).map(k => k.code)
      if (sc.expectFlag ? codes.includes(sc.expectFlag) : codes.length > 0) flagged++
    }
    return { pattern: sc.pattern, expectFlag: sc.expectFlag, flaggedRate: flagged / seeds, seeds, note: sc.note }
  })
}
