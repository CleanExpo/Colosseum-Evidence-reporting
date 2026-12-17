// Uncertainty beside every number (UNI-3607). Counted particles follow counting statistics, so a count
// is never shown on its own: it carries a 95% interval, or a plain note saying what is missing for the
// interval to be calculated. These are descriptive numbers. None is a threshold or a judgement.
//
// Methods (cited so a reader can check the arithmetic):
// - Count interval: the exact (Garwood) Poisson interval. Lower = chi-squared(0.025, 2n) / 2 and
//   upper = chi-squared(0.975, 2n + 2) / 2, computed here through the regularised incomplete gamma
//   function, because P(X <= n; lambda) = Q(n + 1, lambda) and P(X >= n; lambda) = P(n, lambda).
//   Source: F. Garwood, "Fiducial limits for the Poisson distribution", Biometrika 28 (1936) 437-442;
//   tabulated in K. Ulm, "Simple method to calculate the confidence interval of a standardized
//   mortality ratio", Am J Epidemiol 131 (1990) 373-375.
// - Concentration: count / (fraction of trace read x volume in cubic metres). The count interval is
//   divided by the same exposure. Only counting uncertainty is included: flow, volume and collection
//   efficiency errors are not, and the note says so.
// - Indoor/outdoor ratio: the exact conditional interval for a ratio of two Poisson rates. Given
//   I + O = N, I is binomial with p = E_i r_i / (E_i r_i + E_o r_o); a Clopper-Pearson interval for p
//   becomes an interval for the rate ratio through ratio = p / (1 - p) x E_o / E_i.
//   Sources: C. J. Clopper and E. S. Pearson, Biometrika 26 (1934) 404-413; N. E. Breslow and N. E. Day,
//   Statistical Methods in Cancer Research, Vol. II, IARC Scientific Publications No. 82
//   (PubMed 3329634).
// The special functions follow the standard series and continued-fraction forms in Press et al.,
// Numerical Recipes, 3rd ed. (2007), sections 6.1, 6.2 and 6.4.
import { isAirSample, recordedDay, type Sample } from './sample'

export const INTERVAL_LEVEL = 0.95
const ALPHA = 1 - INTERVAL_LEVEL

// ---------- special functions ----------

const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]

/** Natural log of the gamma function (Lanczos approximation, g = 7). */
export function logGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
  const x = z - 1
  let a = 0.99999999999980993
  const t = x + 7.5
  for (let i = 0; i < LANCZOS.length; i++) a += LANCZOS[i] / (x + i + 1)
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
}

/** Regularised lower incomplete gamma P(a, x). */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0
  if (x < a + 1) {
    let sum = 1 / a, term = sum
    for (let n = 1; n < 10_000; n++) {
      term *= x / (a + n)
      sum += term
      if (Math.abs(term) < Math.abs(sum) * 1e-15) break
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a))
  }
  return 1 - gammaQContinued(a, x)
}

function gammaQContinued(a: number, x: number): number {
  const tiny = 1e-300
  let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d
  for (let i = 1; i < 10_000; i++) {
    const an = -i * (i - a)
    b += 2
    d = an * d + b; if (Math.abs(d) < tiny) d = tiny
    c = b + an / c; if (Math.abs(c) < tiny) c = tiny
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 1e-15) break
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h
}

/** Regularised incomplete beta I_x(a, b). */
export function betaI(x: number, a: number, b: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x))
  if (x < (a + 1) / (a + b + 2)) return front * betaContinued(x, a, b) / a
  return 1 - front * betaContinued(1 - x, b, a) / b
}

function betaContinued(x: number, a: number, b: number): number {
  const tiny = 1e-300
  let c = 1, d = 1 - (a + b) * x / (a + 1)
  if (Math.abs(d) < tiny) d = tiny
  d = 1 / d
  let h = d
  for (let m = 1; m < 10_000; m++) {
    const m2 = 2 * m
    let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2))
    d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny
    c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny
    d = 1 / d; h *= d * c
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1))
    d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny
    c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 1e-15) break
  }
  return h
}

/** Find x in [lo, hi] where f(x) = target, for f increasing in x. */
function bisect(f: (x: number) => number, target: number, lo: number, hi: number): number {
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    if (f(mid) < target) lo = mid
    else hi = mid
    if (hi - lo <= 1e-12 * Math.max(1, hi)) break
  }
  return (lo + hi) / 2
}

// ---------- intervals ----------

export type Interval = { lower: number; upper: number | null }

/** Exact (Garwood) 95% interval for a Poisson count. upper is never null for a finite count. */
export function poissonInterval(count: number): Interval {
  if (!Number.isInteger(count) || count < 0) throw new Error('A count must be a whole number of zero or more.')
  const span = count + 20 * Math.sqrt(count + 1) + 20
  // Upper: lambda where P(X <= n; lambda) = alpha/2. Q(n+1, lambda) falls as lambda rises, so solve P(n+1, lambda) = 1 - alpha/2.
  const upper = bisect(l => gammaP(count + 1, l), 1 - ALPHA / 2, 0, span)
  // Lower: lambda where P(X >= n; lambda) = alpha/2, that is P(n, lambda) = alpha/2.
  const lower = count === 0 ? 0 : bisect(l => gammaP(count, l), ALPHA / 2, 0, span)
  return { lower, upper }
}

/** Clopper-Pearson 95% interval for a binomial proportion x of n. */
export function clopperPearson(x: number, n: number): Interval {
  if (!Number.isInteger(x) || !Number.isInteger(n) || x < 0 || n <= 0 || x > n) throw new Error('Needs whole numbers with 0 <= x <= n and n > 0.')
  const lower = x === 0 ? 0 : bisect(p => betaI(p, x, n - x + 1), ALPHA / 2, 0, 1)
  const upper = x === n ? 1 : bisect(p => betaI(p, x + 1, n - x), 1 - ALPHA / 2, 0, 1)
  return { lower, upper }
}

// ---------- results with their interval or a reason ----------

const sig = (n: number) => Number(n.toPrecision(4))

export type NumberWithUncertainty = {
  kind: 'count' | 'concentration' | 'indoor-outdoor-rate-ratio'
  sampleId: string
  comparedWith?: string
  taxon?: string
  unit: string
  value: number | null
  /** 95% interval. upper null means the interval has no finite upper bound (stated in the note). */
  interval95: Interval | null
  formula: string
  method: string
  inputs: Record<string, number | string | boolean | null>
  /** Why a value or an interval could not be calculated, or what the interval leaves out. */
  note?: string
}

const COUNT_METHOD = 'Exact (Garwood) Poisson 95% interval'
const RATIO_METHOD = 'Exact conditional (Clopper-Pearson) 95% interval for a ratio of two Poisson rates'
const COUNTING_ONLY = 'The interval covers counting uncertainty only. Flow, volume and collection-efficiency errors are not included.'

const rawTotal = (s: Sample) => {
  const taxa = s.results?.taxa ?? []
  if (!taxa.length || taxa.some(t => t.rawCount == null)) return null
  return taxa.reduce((t, x) => t + (x.rawCount ?? 0), 0)
}

/** The share of the sample that was counted, or why it is not known. */
function countedShare(s: Sample): { fraction: number } | { missing: string } {
  if (s.type === 'air-culturable-impaction') return { fraction: 1 }
  if (s.type !== 'air-spore-trap') return { missing: 'it is not an air sample, so it has no air volume' }
  const f = s.results?.analysedFraction
  if (f == null) return { missing: 'the share of the trace the lab read is not recorded' }
  if (!(f > 0 && f <= 1)) return { missing: 'the recorded share of the trace read is not between 0 and 1' }
  return { fraction: f }
}

/** A raw count with its 95% interval. */
export function countWithInterval(s: Sample, taxon?: string): NumberWithUncertainty {
  const raw = taxon ? s.results?.taxa?.find(t => t.name === taxon)?.rawCount ?? null : rawTotal(s)
  const base = { kind: 'count' as const, sampleId: s.id, ...(taxon ? { taxon } : {}), unit: 'raw count', formula: 'count as reported by the lab', method: COUNT_METHOD }
  if (raw == null) return { ...base, value: null, interval95: null, inputs: { rawCount: null }, note: taxon ? `Not calculated: no raw count is recorded for ${taxon}.` : 'Not calculated: a raw count is not recorded for every reported taxon.' }
  const iv = poissonInterval(raw)
  return { ...base, value: raw, interval95: { lower: sig(iv.lower), upper: iv.upper == null ? null : sig(iv.upper) }, inputs: { rawCount: raw } }
}

/** Air concentration from the raw count, with the counting interval carried through. */
export function concentrationWithInterval(s: Sample, taxon?: string): NumberWithUncertainty {
  const count = countWithInterval(s, taxon)
  const unit = s.type === 'air-culturable-impaction' ? 'CFU per cubic metre' : 'spores per cubic metre'
  const base = { kind: 'concentration' as const, sampleId: s.id, ...(taxon ? { taxon } : {}), unit, method: COUNT_METHOD,
    formula: 'raw count / (share of sample counted x volume in cubic metres)' }
  const share = countedShare(s)
  const missing: string[] = []
  if (count.value == null) missing.push(taxon ? `no raw count is recorded for ${taxon}` : 'a raw count is not recorded for every reported taxon')
  if ('missing' in share) missing.push(share.missing)
  if (isAirSample(s) && !(s.volumeL != null && s.volumeL > 0)) missing.push('the sampled air volume is not recorded')
  const inputs = { rawCount: count.value, analysedFraction: 'fraction' in share ? share.fraction : null, volumeL: s.volumeL ?? null }
  if (missing.length || !('fraction' in share)) return { ...base, value: null, interval95: null, inputs, note: `Not calculated: ${missing.join('; ')}.` }
  const exposureM3 = share.fraction * (s.volumeL as number) / 1000
  const iv = count.interval95 as Interval
  return {
    ...base,
    value: sig((count.value as number) / exposureM3),
    interval95: { lower: sig(iv.lower / exposureM3), upper: iv.upper == null ? null : sig(iv.upper / exposureM3) },
    inputs,
    note: s.type === 'air-culturable-impaction' ? `${COUNTING_ONLY} Positive-hole correction is not applied.` : COUNTING_ONLY,
  }
}

/** Ratio of the indoor to the outdoor concentration (all reported taxa), with an exact interval. */
export function rateRatioWithInterval(indoor: Sample, outdoor: Sample): NumberWithUncertainty {
  const base = { kind: 'indoor-outdoor-rate-ratio' as const, sampleId: indoor.id, comparedWith: outdoor.id, unit: 'ratio of concentrations', method: RATIO_METHOD,
    formula: '(indoor count / indoor exposure) / (outdoor count / outdoor exposure), exposure = share counted x volume' }
  const I = rawTotal(indoor), O = rawTotal(outdoor)
  const si = countedShare(indoor), so = countedShare(outdoor)
  const missing: string[] = []
  if (indoor.type !== outdoor.type) missing.push('the two samples were taken by different methods, so their counts are not comparable')
  if (recordedDay(indoor.collectedAt) !== recordedDay(outdoor.collectedAt)) missing.push('the two samples were taken on different days')
  if (I == null) missing.push('the indoor raw count is not recorded for every taxon')
  if (O == null) missing.push('the outdoor raw count is not recorded for every taxon')
  if ('missing' in si) missing.push(`indoor: ${si.missing}`)
  if ('missing' in so) missing.push(`outdoor: ${so.missing}`)
  if (!(indoor.volumeL != null && indoor.volumeL > 0)) missing.push('the indoor volume is not recorded')
  if (!(outdoor.volumeL != null && outdoor.volumeL > 0)) missing.push('the outdoor volume is not recorded')
  const inputs = { indoorRawCount: I, outdoorRawCount: O, indoorVolumeL: indoor.volumeL ?? null, outdoorVolumeL: outdoor.volumeL ?? null,
    indoorFraction: 'fraction' in si ? si.fraction : null, outdoorFraction: 'fraction' in so ? so.fraction : null }
  if (missing.length) return { ...base, value: null, interval95: null, inputs, note: `Not calculated: ${missing.join('; ')}.` }
  const Ei = (si as { fraction: number }).fraction * (indoor.volumeL as number)
  const Eo = (so as { fraction: number }).fraction * (outdoor.volumeL as number)
  const i = I as number, o = O as number
  if (i + o === 0) return { ...base, value: null, interval95: null, inputs, note: 'Not calculated: both counts are zero.' }
  const cp = clopperPearson(i, i + o)
  const toRatio = (p: number) => (p / (1 - p)) * (Eo / Ei)
  const upper = cp.upper == null || cp.upper === 1 ? null : sig(toRatio(cp.upper))
  return {
    ...base,
    value: o === 0 ? null : sig((i / Ei) / (o / Eo)),
    interval95: { lower: sig(toRatio(cp.lower)), upper },
    inputs,
    note: [o === 0 ? 'The outdoor count is zero, so the ratio has no single value and the interval has no upper bound.' : '', COUNTING_ONLY].filter(Boolean).join(' '),
  }
}

// ---------- the display rule ----------

const fmt = (n: number) => n.toLocaleString('en-AU', { maximumSignificantDigits: 4 })

/**
 * The display rule: a number is never shown without its 95% interval, or a note saying why it
 * cannot be calculated. Every place that shows one of these numbers goes through this function.
 */
export function formatWithInterval(r: NumberWithUncertainty): string {
  if (r.interval95 == null) return r.note ?? 'Not calculated: the inputs are not recorded.'
  const range = r.interval95.upper == null ? `${fmt(r.interval95.lower)} or more` : `${fmt(r.interval95.lower)} to ${fmt(r.interval95.upper)}`
  const head = r.value == null ? 'No single value' : `${fmt(r.value)} ${r.unit}`
  return `${head} (95% range ${range})`
}

/** Every count, concentration and indoor/outdoor ratio for a job, each with its interval or a reason. */
export function uncertaintyForSamples(samples: Sample[]): NumberWithUncertainty[] {
  const ordered = [...samples].sort((a, b) => a.id.localeCompare(b.id))
  const out: NumberWithUncertainty[] = []
  for (const s of ordered) {
    out.push(countWithInterval(s))
    if (isAirSample(s)) out.push(concentrationWithInterval(s))
  }
  for (const s of ordered.filter(x => isAirSample(x) && x.setting === 'indoor')) {
    for (const o of ordered.filter(x => x.setting === 'outdoor' && x.type === s.type && recordedDay(x.collectedAt) === recordedDay(s.collectedAt))) {
      out.push(rateRatioWithInterval(s, o))
    }
  }
  return out
}
