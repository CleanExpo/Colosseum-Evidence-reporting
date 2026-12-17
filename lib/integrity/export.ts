// Open evidence export (UNI-3607). Facts, provenance, known unknowns and descriptive statistics that
// any model can read. It holds no verdict, score or conclusion field; the schema is published in
// docs/open-evidence-export.schema.json and a test keeps the two in step.
import { runChecks, type KnownUnknown } from './checks'
import { KNOWN_KNOWNS, KNOWN_KNOWNS_VERSION } from './known-knowns'
import { isAirSample, recordedDay, type IntegrityJob, type Sample } from './sample'
import { indoorOutdoorRatio, spearmanRankOrder } from './stats'
import { buildChronology, samplesToRecords, type ChronologyRecord } from './chronology'
import { uncertaintyForSamples } from './uncertainty'

export const EXPORT_SCHEMA_VERSION = '0.2.0'
export const EXPORT_NOTICE = 'Neutral evidence data from Colosseum. It records what was supplied, where it came from, and what is not recorded or cannot be checked. It is not a health, safety or remediation finding, and it gives no pass or fail.'

export type ExportOptions = {
  generatedAt: string
  includeIdentifyingDetails?: boolean
  /** Readings, photos, work records and documents to place on the timeline alongside the samples. */
  otherRecords?: ChronologyRecord[]
}

export function buildOpenExport(job: IntegrityJob, samples: Sample[], opts: ExportOptions) {
  const ordered = [...samples].sort((a, b) => a.id.localeCompare(b.id)).map(s => structuredClone(s))
  const knownUnknowns: KnownUnknown[] = runChecks(job, ordered)
  const statistics: Array<Record<string, unknown>> = []
  for (const s of ordered.filter(x => isAirSample(x) && x.setting === 'indoor')) {
    const controls = ordered.filter(o => o.setting === 'outdoor' && o.type === s.type && recordedDay(o.collectedAt) === recordedDay(s.collectedAt))
    for (const o of controls) {
      statistics.push({ kind: 'indoor-outdoor-ratio', sampleId: s.id, comparedWith: o.id, ...indoorOutdoorRatio(s, o) })
      statistics.push({ kind: 'rank-order', sampleId: s.id, comparedWith: o.id, ...spearmanRankOrder(s, o) })
    }
  }
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    notice: EXPORT_NOTICE,
    generatedAt: opts.generatedAt,
    knownKnownsVersion: KNOWN_KNOWNS_VERSION,
    job: {
      ref: job.ref,
      incidentDate: job.incidentDate,
      notificationDate: job.notificationDate,
      remediationStart: job.remediationStart,
      worksCompleteAt: job.worksCompleteAt,
      ...(opts.includeIdentifyingDetails ? { address: job.address, client: job.client } : {}),
    },
    samples: ordered,
    knownUnknowns,
    statistics: JSON.parse(JSON.stringify(statistics)) as Array<Record<string, unknown>>,
    chronology: JSON.parse(JSON.stringify(buildChronology(job, [...samplesToRecords(ordered), ...(opts.otherRecords ?? [])]))) as ReturnType<typeof buildChronology>,
    uncertainty: JSON.parse(JSON.stringify(uncertaintyForSamples(ordered))) as ReturnType<typeof uncertaintyForSamples>,
    knownKnowns: KNOWN_KNOWNS,
  }
}

export type OpenExport = ReturnType<typeof buildOpenExport>

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function toCsv(ex: OpenExport): string {
  const header = ['jobRef', 'sampleId', 'location', 'code', 'kind', 'field', 'fact', 'knownKnownId']
  const rows = ex.knownUnknowns.map(k => [ex.job.ref, k.sampleId, k.location, k.code, k.kind, k.field, k.fact, k.knownKnownId].map(cell).join(','))
  return [header.join(','), ...rows].join('\n') + '\n'
}
