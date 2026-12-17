// "Why do these two reports disagree?" (UNI-3607). Lists the factual differences between two sets of
// samples for one job: method, locations, timing against the job's work dates, outdoor control, volume,
// laboratory, accreditation and counting uncertainty. It never says which report is right, never scores
// either one, and never makes a health, safety or remediation finding.
import { isAirSample, recordedDay, time, type IntegrityJob, type Sample } from './sample'
import { countUncertainty } from './stats'

export const COMPARISON_NOTICE = 'This comparison lists factual differences between two sets of records for one job. It does not say which report is right, and it is not a health, safety or remediation finding.'

export type ReportSamples = { label: string; samples: Sample[] }
export type Difference = { dimension: string; a: string; b: string; fact: string; knownKnownId: string }
export type Comparison = { jobRef: string; a: string; b: string; differences: Difference[] }

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort()
const list = (xs: string[]) => (xs.length ? xs.join(', ') : 'none recorded')

function phaseByDates(job: IntegrityJob, iso: string): string {
  const at = time(iso), start = time(job.remediationStart)
  if (Number.isNaN(at)) return 'time not recorded'
  if (Number.isNaN(start)) return 'work start not recorded'
  if (at < start) return 'before work'
  const done = time(job.worksCompleteAt)
  return Number.isNaN(done) || at < done ? 'during work' : 'after work'
}

function summarise(job: IntegrityJob, r: ReportSamples) {
  const air = r.samples.filter(isAirSample)
  const indoorAir = air.filter(s => s.setting === 'indoor')
  const raws = r.samples.flatMap(s => (s.results?.taxa ?? []).map(t => t.rawCount).filter((n): n is number => n != null && n > 0))
  const lowest = raws.length ? Math.min(...raws) : null
  const notShown = r.samples.filter(s => s.lab?.methodAccredited !== 'yes').length
  const controlled = indoorAir.filter(s => air.some(o => o.setting === 'outdoor' && o.type === s.type && recordedDay(o.collectedAt) === recordedDay(s.collectedAt))).length
  return {
    method: list(uniq(r.samples.map(s => s.type))),
    analysisMethod: list(uniq(r.samples.map(s => s.lab?.analysisMethod ?? ''))),
    locations: uniq(r.samples.filter(s => s.setting === 'indoor').map(s => s.location)),
    timing: list(uniq(r.samples.map(s => `${s.collectedAt ? recordedDay(s.collectedAt) : 'date not recorded'} (${phaseByDates(job, s.collectedAt)})`))),
    outdoorControl: indoorAir.length === 0 ? 'no indoor air samples'
      : controlled === indoorAir.length ? 'every indoor air sample has a same-day outdoor sample by the same method'
      : `${indoorAir.length - controlled} of ${indoorAir.length} indoor air samples have no same-day outdoor sample by the same method`,
    volume: list(uniq(air.map(s => (s.volumeL != null ? `${s.volumeL} L` : 'volume not recorded')))),
    laboratory: list(uniq(r.samples.map(s => s.lab?.name ?? 'laboratory not recorded'))),
    accreditation: notShown === 0 ? 'method accreditation shown for every sample' : `method accreditation not shown for ${notShown} of ${r.samples.length} samples`,
    counting: lowest == null ? 'no raw counts recorded' : `lowest raw count ${lowest}, about ±${Math.round((countUncertainty(lowest) ?? 0) * 100)}%`,
  }
}

const DIMENSIONS: Array<{ key: keyof ReturnType<typeof summarise>; dimension: string; kk: string; fact: string }> = [
  { key: 'method', dimension: 'method', kk: 'KK-METHODS-NOT-INTERCHANGEABLE', fact: 'The reports use different sampling methods, and results from different methods are not interchangeable.' },
  { key: 'analysisMethod', dimension: 'analysis-method', kk: 'KK-METHODS-NOT-INTERCHANGEABLE', fact: 'The laboratories analysed the samples by different methods.' },
  { key: 'locations', dimension: 'locations', kk: 'KK-SINGLE-SAMPLE', fact: 'The reports sampled different indoor locations, and concentrations vary from room to room.' },
  { key: 'timing', dimension: 'timing', kk: 'KK-PHASE-TIMING', fact: 'The samples were taken at different times relative to the job\'s recorded work dates.' },
  { key: 'outdoorControl', dimension: 'outdoor-control', kk: 'KK-OUTDOOR-CONTROL', fact: 'The reports differ in whether indoor air samples have a same-day outdoor comparison.' },
  { key: 'volume', dimension: 'volume', kk: 'KK-VOLUME-ARITHMETIC', fact: 'The sampled air volumes differ, so raw counts are not directly comparable.' },
  { key: 'laboratory', dimension: 'laboratory', kk: 'KK-METHODS-NOT-INTERCHANGEABLE', fact: 'Different laboratories analysed the samples, and results from different laboratories are not interchangeable.' },
  { key: 'accreditation', dimension: 'accreditation', kk: 'KK-ACCREDITATION', fact: 'The records differ in whether the laboratory is shown to be accredited for the method used.' },
  { key: 'counting', dimension: 'counting-uncertainty', kk: 'KK-COUNT-UNCERTAINTY', fact: 'The reports rest on raw counts with different counting uncertainty.' },
]

export function compareReports(job: IntegrityJob, a: ReportSamples, b: ReportSamples): Comparison {
  const sa = summarise(job, a), sb = summarise(job, b)
  const differences: Difference[] = []
  for (const d of DIMENSIONS) {
    const va = sa[d.key], vb = sb[d.key]
    if (Array.isArray(va) && Array.isArray(vb)) {
      if (va.join('|') === vb.join('|')) continue
      const onlyA = va.filter(x => !vb.includes(x)), onlyB = vb.filter(x => !va.includes(x))
      differences.push({ dimension: d.dimension, a: list(va), b: list(vb), knownKnownId: d.kk,
        fact: `${d.fact} Only in ${a.label}: ${list(onlyA)}. Only in ${b.label}: ${list(onlyB)}.` })
      continue
    }
    if (va === vb) continue
    differences.push({ dimension: d.dimension, a: String(va), b: String(vb), fact: d.fact, knownKnownId: d.kk })
  }
  return { jobRef: job.ref, a: a.label, b: b.label, differences }
}

const LABELS: Record<string, string> = {
  method: 'Sampling method', 'analysis-method': 'Analysis method', locations: 'Indoor locations', timing: 'Timing',
  'outdoor-control': 'Outdoor comparison', volume: 'Air volume', laboratory: 'Laboratory', accreditation: 'Laboratory accreditation',
  'counting-uncertainty': 'Counting uncertainty',
}

export function renderComparison(c: Comparison): string {
  const lines = [COMPARISON_NOTICE, '', `Job ${c.jobRef}: ${c.a} compared with ${c.b}.`, '']
  if (!c.differences.length) lines.push('The two sets of records show no differences in the dimensions compared.')
  for (const d of c.differences) {
    lines.push(`${LABELS[d.dimension] ?? d.dimension}`)
    lines.push(`  ${c.a}: ${d.a}`)
    lines.push(`  ${c.b}: ${d.b}`)
    lines.push(`  ${d.fact}`)
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}
