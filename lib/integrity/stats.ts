// Descriptive statistics (UNI-3607). Each result carries its inputs and formula. None is a threshold,
// a comparison against a limit, or a judgement about the building.
import { recordedDay, type Sample } from './sample'

const round = (n: number, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp
const totalRaw = (s: Sample) => (s.results?.taxa ?? []).reduce((t, x) => t + (x.rawCount ?? 0), 0)

/** Relative counting uncertainty of a raw count (about 1/sqrt(n)). Null for zero or missing counts. */
export function countUncertainty(raw: number | undefined): number | null {
  if (!raw || raw <= 0) return null
  return 1 / Math.sqrt(raw)
}

export function indoorOutdoorRatio(indoor: Sample, outdoor: Sample) {
  const indoorTotalRaw = totalRaw(indoor)
  const outdoorTotalRaw = totalRaw(outdoor)
  const sameMethod = indoor.type === outdoor.type
  const sameDay = recordedDay(indoor.collectedAt) === recordedDay(outdoor.collectedAt)
  const volumesDiffer = indoor.volumeL != null && outdoor.volumeL != null && indoor.volumeL !== outdoor.volumeL
  return {
    value: outdoorTotalRaw > 0 ? round(indoorTotalRaw / outdoorTotalRaw) : null,
    formula: 'indoor total raw count / outdoor total raw count',
    inputs: { indoorTotalRaw, outdoorTotalRaw, sameMethod, sameDay },
    note: outdoorTotalRaw === 0 ? 'Outdoor total raw count is zero, so no ratio is calculated.'
      : volumesDiffer ? 'Sampled volumes differ, so raw counts are not directly comparable.' : undefined,
  }
}

function ranks(values: number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v)
  const r = new Array<number>(values.length)
  for (let k = 0; k < order.length;) {
    let j = k
    while (j + 1 < order.length && order[j + 1].v === order[k].v) j++
    const avg = (k + j) / 2 + 1
    for (let m = k; m <= j; m++) r[order[m].i] = avg
    k = j + 1
  }
  return r
}

function pearson(a: number[], b: number[]): number | null {
  const n = a.length
  const ma = a.reduce((t, x) => t + x, 0) / n
  const mb = b.reduce((t, x) => t + x, 0) / n
  let num = 0, da = 0, db = 0
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return da === 0 || db === 0 ? null : num / Math.sqrt(da * db)
}

/** Spearman rank-order correlation of raw counts for the taxa both samples report. Needs three or more shared taxa. */
export function spearmanRankOrder(a: Sample, b: Sample) {
  const bMap = new Map((b.results?.taxa ?? []).map(t => [t.name, t.rawCount ?? 0]))
  const shared = (a.results?.taxa ?? []).filter(t => bMap.has(t.name)).map(t => t.name).sort()
  const base = { formula: 'Spearman rank correlation of raw counts for shared taxa (ties averaged)', sharedTaxa: shared.length }
  if (shared.length < 3) return { ...base, value: null, note: 'Fewer than three taxa are reported in both samples, so no rank order is calculated.' }
  const aMap = new Map((a.results?.taxa ?? []).map(t => [t.name, t.rawCount ?? 0]))
  const rho = pearson(ranks(shared.map(n => aMap.get(n) ?? 0)), ranks(shared.map(n => bMap.get(n) ?? 0)))
  return { ...base, value: rho == null ? null : round(rho), note: rho == null ? 'All counts are equal in one sample, so no rank order is calculated.' : undefined }
}
