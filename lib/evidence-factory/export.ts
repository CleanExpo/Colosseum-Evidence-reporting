// Evidence factory (UNI-3607), slice 1: the neutral machine-readable export.
//
// Plain JSON any open model or tool can read without Colosseum: what the record shows, what it does not show,
// the questions that would settle the gaps, and every source each line rests on. It holds no verdict, score or
// conclusion field. The schema is published in docs/evidence-factory-export.schema.json; a test keeps the two in
// step. Identifying details (address, client) are never included.
import { runEvidenceFactory, READINGS, type FactoryResult } from './engine'
import type { JobEvidence } from './facts'
import { SOURCES } from './sources'
import type { Source } from './types'

export const FACTORY_EXPORT_SCHEMA = 'colosseum.evidence-factory.export'
export const FACTORY_EXPORT_VERSION = '1.0.0'
export const FACTORY_EXPORT_NOTICE = 'Neutral evidence data from Colosseum. Each line says whether the record is consistent with what the sampling method expects, departs from it, or cannot be determined from this evidence, and names the published sources it rests on. It is not a health, safety, building or remediation finding, and it gives no verdict.'

export const READING_MEANINGS: Record<(typeof READINGS)[number], string> = {
  'consistent-with-method': 'The record contains what the method expects for this point.',
  'departs-from-method': 'The record shows something different from what the method expects for this point.',
  'cannot-be-determined': 'The record lacks a fact needed to say either way; the missing facts are listed and asked for.',
  'known-limitation': 'A known unknown: something this kind of evidence cannot show, whatever the record says.',
}

export type FactoryExport = {
  schema: typeof FACTORY_EXPORT_SCHEMA
  schemaVersion: string
  notice: string
  generatedAt: string
  libraryVersion: string
  jurisdiction: FactoryResult['jurisdiction']
  job: { ref: string; incidentDate?: string; notificationDate?: string; remediationStart?: string; worksCompleteAt?: string }
  readingMeanings: typeof READING_MEANINGS
  counts: FactoryResult['counts']
  findings: FactoryResult['findings']
  questions: FactoryResult['questions']
  sources: Source[]
}

export function buildFactoryExport(ev: JobEvidence, generatedAt: string): FactoryExport {
  const r = runEvidenceFactory(ev)
  const cited = new Set(r.findings.flatMap(f => f.citations.map(c => c.sourceId)))
  const j = ev.job
  const job = JSON.parse(JSON.stringify({ ref: j.ref, incidentDate: j.incidentDate, notificationDate: j.notificationDate, remediationStart: j.remediationStart, worksCompleteAt: j.worksCompleteAt })) as FactoryExport['job']
  return JSON.parse(JSON.stringify({
    schema: FACTORY_EXPORT_SCHEMA,
    schemaVersion: FACTORY_EXPORT_VERSION,
    notice: FACTORY_EXPORT_NOTICE,
    generatedAt,
    libraryVersion: r.libraryVersion,
    jurisdiction: r.jurisdiction,
    job,
    readingMeanings: READING_MEANINGS,
    counts: r.counts,
    findings: r.findings,
    questions: r.questions,
    sources: SOURCES.filter(s => cited.has(s.id)),
  })) as FactoryExport
}
