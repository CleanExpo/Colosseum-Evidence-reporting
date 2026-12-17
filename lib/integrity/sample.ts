// Evidence integrity engine (UNI-3607): the sample record.
// Plain types and pure functions only, with no framework or database imports, so the engine can move
// into RestoreAssist (where the Colosseum engine lives) or a shared package unchanged.

export type SampleType = 'air-spore-trap' | 'air-culturable-impaction' | 'tape-lift' | 'swab' | 'bulk' | 'dust'
export type SampleSetting = 'indoor' | 'outdoor'
export type SamplePhase = 'before' | 'during' | 'after' | 'unlabelled'

export type SampleConditions = {
  hvacOperating?: boolean
  doorsWindows?: string
  /** What was happening near the sampler before and during sampling, in the recorder's words. "none" if nothing. */
  activityNearSampler?: string
  airFiltrationRunning?: boolean
  temperatureC?: number
  weather?: string
}

export type ChainOfCustody = {
  collector?: string
  relinquishedAt?: string
  receivedByLab?: string
  receivedAt?: string
}

export type LabDetails = {
  name?: string
  accreditationBody?: string
  accreditationNumber?: string
  /** Whether the lab's published scope of accreditation lists this analysis method. */
  methodAccredited?: 'yes' | 'no' | 'unknown'
  labSampleId?: string
  analysisMethod?: string
}

export type TaxonResult = { name: string; rawCount?: number; concentration?: number; unit?: string }

export type SampleResults = {
  taxa?: TaxonResult[]
  /** Share of the spore-trap trace the analyst read, from 0 to 1 (for example 0.25 for a quarter of the trace). As stated by the lab; never assumed. */
  analysedFraction?: number
}

export type Sample = {
  id: string
  jobRef: string
  type: SampleType
  setting: SampleSetting
  location: string
  /** ISO 8601 with offset, as recorded. */
  collectedAt: string
  phase: SamplePhase
  device?: string
  flowLpm?: number
  durationMin?: number
  volumeL?: number
  flowCheck?: { pre?: number; post?: number }
  conditions?: SampleConditions
  chainOfCustody?: ChainOfCustody
  lab?: LabDetails
  results?: SampleResults
  /** Record refs (worksheet, lab report, chain-of-custody form) this sample was read from. */
  sourceRecordRefs?: string[]
}

export type IntegrityJob = {
  ref: string
  /** YYYY-MM-DD */
  incidentDate?: string
  /** When the business was first told of the incident. YYYY-MM-DD or ISO 8601. */
  notificationDate?: string
  remediationStart?: string
  worksCompleteAt?: string
  address?: string
  client?: string
}

export const isAirSample = (s: Pick<Sample, 'type'>) => s.type === 'air-spore-trap' || s.type === 'air-culturable-impaction'

/** The calendar day as written in the recorded timestamp, so a sample is never moved to another day by time-zone conversion. */
export const recordedDay = (iso: string) => iso.slice(0, 10)

export const time = (iso?: string) => {
  if (!iso) return NaN
  return Date.parse(iso)
}
