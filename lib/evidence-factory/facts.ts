// Evidence factory (UNI-3607), slice 1: the fact register and how facts are read from a job's evidence.
//
// Facts come from the sample records (lib/integrity/sample.ts) plus anything the record holds that the
// sample type does not (moisture context, the purpose of a surface sample). A fact that is not in the record
// is left out, never guessed: the engine then reports "cannot be determined" and asks for it.
import { isAirSample, recordedDay, time, type IntegrityJob, type Sample } from '../integrity/sample'
import type { FactSpec, Facts, Jurisdiction } from './types'

const T = 'field technician' as const
const L = 'laboratory' as const
const A = 'assessor' as const
const J = 'job record' as const

const spec = (key: string, type: FactSpec['type'], question: string, holder: FactSpec['holder'], extra: Partial<FactSpec> = {}): FactSpec =>
  ({ key, type, question, holder, ...extra })

/** Every fact an atom may read. A test fails if an atom reads a fact that is not here. */
export const FACTS: Record<string, FactSpec> = Object.fromEntries([
  spec('sample.isAir', 'boolean', 'Is this an air sample?', J),
  spec('sample.isSurface', 'boolean', 'Is this a surface, bulk or dust sample?', J),
  spec('sample.setting', 'enum', 'Was the sample taken indoors or outdoors?', T, { options: ['indoor', 'outdoor'] }),
  spec('sample.type', 'enum', 'Which sampling method was used?', T),
  spec('air.flowLpm', 'number', 'What flow rate was the sampler set to?', T, { unit: 'L/min' }),
  spec('air.durationMin', 'number', 'How long did the sampler run?', T, { unit: 'min' }),
  spec('air.volumeArithmeticMatches', 'boolean', 'What were the flow rate, the sampling time and the recorded volume? All three are needed to check the volume arithmetic.', T),
  spec('air.flowCheckPre', 'number', 'What flow was measured before sampling, and with what calibrated device?', T, { unit: 'L/min' }),
  spec('air.flowCheckPost', 'number', 'What flow was measured after sampling?', T, { unit: 'L/min' }),
  spec('air.hvacOperating', 'boolean', 'Was the air conditioning or ventilation running during sampling?', T),
  spec('air.doorsWindows', 'text', 'Were doors and windows open or closed during sampling?', T),
  spec('air.activityNearSampler', 'text', 'What was happening near the sampler before and during sampling (people, cleaning, demolition, or none)?', T),
  spec('air.airFiltrationRunning', 'boolean', 'Were air scrubbers or other air filtration running during sampling?', T),
  spec('air.activityNone', 'boolean', 'Was there any activity near the sampler before or during sampling?', T),
  spec('air.outdoorReferenceSameDayMethod', 'boolean', 'Was an outdoor sample taken the same day by the same method?', T),
  spec('air.replicatesAtLocationSameDay', 'number', 'How many samples were taken at this location that day by this method?', T),
  spec('air.otherPhaseSamplesAtLocation', 'number', 'Were samples taken at this location in other phases of the work?', J),
  spec('air.otherPhaseSameMethodAndLab', 'boolean', 'Were the samples from other phases at this location taken by the same method and read by the same laboratory and analysis method?', L),
  spec('lab.accreditationBody', 'text', 'Which body accredits the laboratory (for example NATA in Australia, IANZ in New Zealand)?', L),
  spec('lab.accreditationBodyRecognised', 'boolean', 'Is the laboratory accredited by the national body for this jurisdiction, or by another signatory to the ILAC arrangement?', L),
  spec('lab.methodOnScope', 'enum', "Is this analysis method listed on the laboratory's published scope of accreditation?", L, { options: ['yes', 'no'] }),
  spec('lab.analysisMethod', 'text', 'Which analysis method did the laboratory use (for example direct microscopy, culture, qPCR)?', L),
  spec('custody.collector', 'text', 'Who collected the sample?', T),
  spec('custody.relinquishedAt', 'text', 'When was the sample handed over for transport to the laboratory?', T),
  spec('custody.receivedByLab', 'text', 'Which laboratory received the sample?', L),
  spec('custody.receivedAt', 'text', 'When did the laboratory receive the sample?', L),
  spec('custody.inTimeOrder', 'boolean', 'What are the collection, hand-over and receipt times? All three are needed to check the order.', J),
  spec('surface.purpose', 'text', 'What question was this surface sample meant to answer (for example: identify growth, or show whether cleaning removed it)?', A),
  spec('surface.inspectionRecordLinked', 'boolean', 'Is the surface sample linked to an inspection record (photo and location of what was sampled)?', T),
  spec('job.hasAirSamples', 'boolean', 'Are any air samples recorded for the job?', J),
  spec('job.hasSamples', 'boolean', 'Are any samples recorded for the job?', J),
  spec('job.anyQpcrIndexReported', 'boolean', 'Does any result use a dust qPCR mould index (such as ERMI)?', L),
  spec('job.indoorOutdoorPairs', 'number', 'How many indoor air samples have a same-day outdoor sample by the same method?', J),
  spec('job.maxIndoorAirSamplesSameDay', 'number', 'How many indoor air samples by one method were taken on the busiest sampling day?', J),
  spec('moisture.readingsRecorded', 'boolean', 'Were moisture readings taken of the affected materials, and are they in the record?', T),
  spec('moisture.parameterKind', 'enum', 'What do the moisture readings measure: moisture within the material, at the surface, or relative humidity of the air?', T, { options: ['material', 'surface', 'air-relative-humidity', 'equilibrium-relative-humidity', 'mixed'] }),
  spec('moisture.referenceReadingRecorded', 'boolean', 'Was a reading taken of the same material in an unaffected area, to show what is normal for that material here?', T),
  spec('moisture.sourceIdentified', 'boolean', 'Has the source of the moisture been identified and recorded (leak, rising damp, condensation, weather)?', A),
].map(s => [s.key, s]))

/** Extra facts the sample record does not hold: job-level, and per sample by id. */
export type EvidenceExtras = {
  job?: Facts
  samples?: Record<string, Facts>
}

export type JobEvidence = {
  job: IntegrityJob
  samples: Sample[]
  jurisdiction: Jurisdiction
  extras?: EvidenceExtras
}

const SURFACE_TYPES = new Set<Sample['type']>(['tape-lift', 'swab', 'bulk', 'dust'])
const NATIONAL_BODY: Record<Jurisdiction, RegExp> = { AU: /^\s*NATA\b/i, NZ: /^\s*IANZ\b/i }
const NO_ACTIVITY = new Set(['none', 'no', 'nil', 'nothing'])
const QPCR_INDEX = /\b(ERMI|HERTSMI|qPCR index)\b/i

/** Whole-litre rounding is the only tolerance: a volume written to the nearest litre still matches. */
const VOLUME_ROUNDING_L = 0.5

const put = (f: Facts, key: string, v: string | number | boolean | undefined | null) => {
  if (v === undefined || v === null || v === '') return
  f[key] = v
}

/** Facts for one sample, read from the record and the other samples on the job. */
export function sampleFacts(ev: JobEvidence, s: Sample): Facts {
  const f: Facts = {}
  const air = isAirSample(s)
  const day = recordedDay(s.collectedAt)
  put(f, 'sample.isAir', air)
  put(f, 'sample.isSurface', SURFACE_TYPES.has(s.type))
  put(f, 'sample.setting', s.setting)
  put(f, 'sample.type', s.type)

  if (air) {
    put(f, 'air.flowLpm', s.flowLpm)
    put(f, 'air.durationMin', s.durationMin)
    if (s.flowLpm != null && s.durationMin != null && s.volumeL != null) {
      put(f, 'air.volumeArithmeticMatches', Math.abs(s.volumeL - s.flowLpm * s.durationMin) <= VOLUME_ROUNDING_L)
    }
    put(f, 'air.flowCheckPre', s.flowCheck?.pre)
    put(f, 'air.flowCheckPost', s.flowCheck?.post)
    const c = s.conditions ?? {}
    put(f, 'air.hvacOperating', c.hvacOperating)
    put(f, 'air.doorsWindows', c.doorsWindows)
    put(f, 'air.activityNearSampler', c.activityNearSampler)
    put(f, 'air.airFiltrationRunning', c.airFiltrationRunning)
    if (c.activityNearSampler != null && c.activityNearSampler.trim() !== '') {
      put(f, 'air.activityNone', NO_ACTIVITY.has(c.activityNearSampler.trim().toLowerCase()))
    }
    put(f, 'air.outdoorReferenceSameDayMethod', ev.samples.some(o => o.setting === 'outdoor' && o.type === s.type && recordedDay(o.collectedAt) === day))
    put(f, 'air.replicatesAtLocationSameDay', ev.samples.filter(o => o.setting === s.setting && o.location === s.location && o.type === s.type && recordedDay(o.collectedAt) === day).length)
    const others = ev.samples.filter(o => o.id !== s.id && isAirSample(o) && o.setting === s.setting && o.location === s.location && o.phase !== 'unlabelled' && s.phase !== 'unlabelled' && o.phase !== s.phase)
    put(f, 'air.otherPhaseSamplesAtLocation', others.length)
    if (others.length) {
      const known = (x?: string) => x != null && x.trim() !== ''
      const comparable = others.every(o => known(o.lab?.name) && known(s.lab?.name) && known(o.lab?.analysisMethod) && known(s.lab?.analysisMethod))
      if (comparable) put(f, 'air.otherPhaseSameMethodAndLab', others.every(o => o.type === s.type && o.lab?.name === s.lab?.name && o.lab?.analysisMethod === s.lab?.analysisMethod))
    }
  }

  const lab = s.lab ?? {}
  put(f, 'lab.accreditationBody', lab.accreditationBody)
  if (lab.accreditationBody) {
    const national = NATIONAL_BODY[ev.jurisdiction].test(lab.accreditationBody)
    const ilac = ev.extras?.samples?.[s.id]?.['lab.ilacSignatoryBody'] === true
    put(f, 'lab.accreditationBodyRecognised', national || ilac)
  }
  if (lab.methodAccredited === 'yes' || lab.methodAccredited === 'no') put(f, 'lab.methodOnScope', lab.methodAccredited)
  put(f, 'lab.analysisMethod', lab.analysisMethod)

  const c = s.chainOfCustody ?? {}
  put(f, 'custody.collector', c.collector)
  put(f, 'custody.relinquishedAt', c.relinquishedAt)
  put(f, 'custody.receivedByLab', c.receivedByLab)
  put(f, 'custody.receivedAt', c.receivedAt)
  const tc = time(s.collectedAt), tr = time(c.relinquishedAt), tl = time(c.receivedAt)
  if (![tc, tr, tl].some(Number.isNaN)) put(f, 'custody.inTimeOrder', tc <= tr && tr <= tl)

  // Recorded facts the sample type has no field for; the record wins over nothing, never over a derived value.
  for (const [k, v] of Object.entries(ev.extras?.samples?.[s.id] ?? {})) if (!(k in f)) put(f, k, v)
  return f
}

/** Facts about the job as a whole. */
export function jobFacts(ev: JobEvidence): Facts {
  const f: Facts = {}
  const air = ev.samples.filter(isAirSample)
  put(f, 'job.hasSamples', ev.samples.length > 0)
  put(f, 'job.hasAirSamples', air.length > 0)
  put(f, 'job.anyQpcrIndexReported', ev.samples.some(s => QPCR_INDEX.test(s.lab?.analysisMethod ?? '')))
  const indoor = air.filter(s => s.setting === 'indoor')
  put(f, 'job.indoorOutdoorPairs', indoor.filter(s => air.some(o => o.setting === 'outdoor' && o.type === s.type && recordedDay(o.collectedAt) === recordedDay(s.collectedAt))).length)
  const perDay = new Map<string, number>()
  for (const s of indoor) {
    const k = `${recordedDay(s.collectedAt)}|${s.type}`
    perDay.set(k, (perDay.get(k) ?? 0) + 1)
  }
  put(f, 'job.maxIndoorAirSamplesSameDay', Math.max(0, ...perDay.values()))
  for (const [k, v] of Object.entries(ev.extras?.job ?? {})) if (!(k in f)) put(f, k, v)
  return f
}
