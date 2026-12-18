// Lab report reader (UNI-3607). Turns the text of a laboratory results certificate into sample fields
// for the integrity engine. Every value read carries the exact line it came from, the text quoted from
// that line, and a confidence. Nothing is guessed: a value that is not in the text stays missing, and
// the integrity checks then list it as a known unknown.
//
// Pure functions over extracted text, with no framework or database imports. An optional AI reader can
// fill fields the parser missed, but it is off unless a caller passes one in, and it obeys the same rule:
// quote the source line or the value is dropped.
import type { Sample, SampleType, TaxonResult } from './sample'

export type ReadVia = 'labelled' | 'table' | 'heading' | 'ai'

export type ReadField<T> = {
  value: T
  /** The text exactly as it appears in sourceLine. */
  quoted: string
  /** The full line of the report the value was read from. */
  sourceLine: string
  /** 0 to 1. Labelled and table reads are higher than headings; AI reads are lowest. */
  confidence: number
  via: ReadVia
}

export type ReadTaxon = { name: ReadField<string>; rawCount?: ReadField<number>; concentration?: ReadField<number> }

export type ReadSample = {
  id: ReadField<string>
  type?: ReadField<SampleType>
  location?: ReadField<string>
  collectedAt?: ReadField<string>
  volumeL?: ReadField<number>
  flowLpm?: ReadField<number>
  durationMin?: ReadField<number>
  device?: ReadField<string>
  /** Free-text result, e.g. a tape-lift description. Never converted to counts. */
  resultText?: ReadField<string>
  totalConcentration?: ReadField<number>
  taxa: ReadTaxon[]
}

export type LabReportRead = {
  lab: {
    name?: ReadField<string>
    accreditationBody?: ReadField<string>
    accreditationNumber?: ReadField<string>
    analysisMethod?: ReadField<string>
    receivedAt?: ReadField<string>
  }
  samples: ReadSample[]
  /** Lines that held text but matched no known layout, so a person can check nothing was missed. */
  unreadLines: string[]
  aiUsed: boolean
  /** AI suggestions that were refused, with the reason. */
  dropped: Array<{ sampleId: string; field: string; reason: string }>
}

const CONF = { labelled: 0.95, table: 0.9, heading: 0.7, ai: 0.6 } as const

function field<T>(value: T, quoted: string, sourceLine: string, via: ReadVia): ReadField<T> {
  if (!sourceLine.includes(quoted)) throw new Error(`Reader bug: "${quoted}" is not in its source line`)
  return { value, quoted, sourceLine, confidence: CONF[via], via }
}

const num = (s: string) => {
  const n = Number(s.replace(/,/g, ''))
  return Number.isFinite(n) ? n : undefined
}

function typeFromText(text: string, line: string): ReadField<SampleType> | undefined {
  const scan: Array<[RegExp, SampleType]> = [
    [/tape[\s-]?lift/i, 'tape-lift'],
    [/culturable|\bCFU\b|culture/i, 'air-culturable-impaction'],
    [/spore[\s-]?trap/i, 'air-spore-trap'],
  ]
  for (const candidate of [line, ...text.split('\n')]) {
    for (const [re, type] of scan) {
      const m = candidate.match(re)
      if (m) return field(type, m[0], candidate, candidate === line ? 'labelled' : 'heading')
    }
  }
  return undefined
}

const TABLE_KEYS: Array<[RegExp, keyof ColumnMap]> = [
  [/sample\s*id|lab\s*sample/i, 'id'],
  [/location/i, 'location'],
  [/volume/i, 'volume'],
  [/taxon|organism|fung/i, 'taxon'],
  [/raw/i, 'raw'],
  [/\/\s*m3|per\s*m|cfu|count\s*\/|concentration/i, 'conc'],
]
type ColumnMap = { id?: number; location?: number; volume?: number; taxon?: number; raw?: number; conc?: number }

const cells = (line: string) => line.split('|').map(c => c.trim())

export function readLabReport(text: string): LabReportRead {
  const lines = text.split('\n')
  const out: LabReportRead = { lab: {}, samples: [], unreadLines: [], aiUsed: false, dropped: [] }
  const byId = new Map<string, ReadSample>()
  const getSample = (id: string, line: string, via: ReadVia) => {
    let s = byId.get(id)
    if (!s) {
      s = { id: field(id, id, line, via), taxa: [] }
      const t = typeFromText(text, line)
      if (t) s.type = t
      byId.set(id, s)
      out.samples.push(s)
    }
    return s
  }

  let columns: ColumnMap | null = null
  let block: ReadSample | null = null
  let firstContent = true

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) { block = null; continue }

    // Laboratory heading details.
    if (firstContent) {
      firstContent = false
      if (!/[|:]/.test(trimmed) && !/^sample\b/i.test(trimmed)) { out.lab.name = field(trimmed, trimmed, line, 'heading'); continue }
    }
    const acc = trimmed.match(/accreditation(?:\s*no\.?)?\s*:?\s*(NATA|IANZ|A2LA|UKAS)?\s*(?:no\.?\s*)?(\d{3,})/i)
    if (acc) {
      if (acc[1]) out.lab.accreditationBody = field(acc[1], acc[1], line, 'labelled')
      else if (/\bNATA\b/.test(trimmed)) out.lab.accreditationBody = field('NATA', 'NATA', line, 'labelled')
      out.lab.accreditationNumber = field(acc[2], acc[2], line, 'labelled')
      continue
    }
    const method = trimmed.match(/^(?:analysis\s+)?method\s*:\s*(.+)$/i) ?? trimmed.match(/,\s*method\s*:\s*(.+)$/i)
    if (method && !/\|/.test(trimmed)) {
      out.lab.analysisMethod = field(method[1].trim(), method[1].trim(), line, 'labelled')
      if (!/^(analysis\s+)?method/i.test(trimmed)) { /* heading line that also names the sample type */ }
      continue
    }
    const received = trimmed.match(/date\s+received\s*:\s*(.+)$/i)
    if (received) { out.lab.receivedAt = field(received[1].trim(), received[1].trim(), line, 'labelled'); continue }

    // Layout A: a pipe table with a header row.
    if (trimmed.includes('|') && /sample\s*id/i.test(trimmed) && !/:/.test(trimmed)) {
      columns = {}
      cells(trimmed).forEach((c, i) => {
        for (const [re, key] of TABLE_KEYS) if (re.test(c) && columns![key] == null) { columns![key] = i; break }
      })
      continue
    }
    if (columns && trimmed.includes('|') && !/:/.test(trimmed)) {
      const row = cells(trimmed)
      const id = columns.id != null ? row[columns.id] : undefined
      if (id) {
        const s = getSample(id, line, 'table')
        if (columns.location != null && row[columns.location] && !s.location) s.location = field(row[columns.location], row[columns.location], line, 'table')
        const vol = columns.volume != null ? row[columns.volume] : undefined
        if (vol && num(vol) != null && !s.volumeL) s.volumeL = field(num(vol)!, vol, line, 'table')
        const taxon = columns.taxon != null ? row[columns.taxon] : undefined
        if (taxon) {
          const t: ReadTaxon = { name: field(taxon, taxon, line, 'table') }
          const raw = columns.raw != null ? row[columns.raw] : undefined
          if (raw && num(raw) != null) t.rawCount = field(num(raw)!, raw, line, 'table')
          const conc = columns.conc != null ? row[columns.conc] : undefined
          if (conc && num(conc) != null) t.concentration = field(num(conc)!, conc, line, 'table')
          s.taxa.push(t)
        }
        continue
      }
    }

    // Layout C: one sample per line as "key: value | key: value".
    if (trimmed.includes('|') && /:/.test(trimmed)) {
      const pairs = new Map<string, string>()
      for (const c of cells(trimmed)) {
        const m = c.match(/^(.+?)\s*(?:no\.|:)\s*(.+)$/i)
        if (m) pairs.set(m[1].toLowerCase().replace(/\s+/g, ' ').trim(), m[2].trim())
      }
      const id = pairs.get('lab sample') ?? pairs.get('sample') ?? pairs.get('sample id')
      if (id) {
        const s = getSample(id, line, 'labelled')
        const loc = pairs.get('location')
        if (loc) s.location = field(loc, loc, line, 'labelled')
        const result = pairs.get('result')
        if (result) s.resultText = field(result, result, line, 'labelled')
        continue
      }
    }

    // Layout D: "Sample X  Location: Y  Volume N L  Total CFU/m3: Z" on one line.
    const inline = trimmed.match(/^sample\s+(\S+)\s+location:\s*(.+?)\s{2,}volume\s+([\d.,]+)\s*L(?:\s+total\s+(?:cfu|spores)\/m3:\s*([\d.,]+))?/i)
    if (inline) {
      const s = getSample(inline[1], line, 'labelled')
      s.location = field(inline[2].trim(), inline[2].trim(), line, 'labelled')
      s.volumeL = field(num(inline[3])!, inline[3], line, 'labelled')
      if (inline[4] && num(inline[4]) != null) s.totalConcentration = field(num(inline[4])!, inline[4], line, 'labelled')
      continue
    }

    // Layout B: labelled blocks starting with "Sample: X".
    const start = trimmed.match(/^sample\s*(?:id|no\.?)?\s*:\s*(\S+)/i)
    if (start) { block = getSample(start[1], line, 'labelled'); continue }
    if (block) {
      const kv = trimmed.match(/^(location|collected|sampled|volume|flow(?:\s*rate)?|duration|device)\s*:\s*(.+)$/i)
      if (kv) {
        const key = kv[1].toLowerCase(), raw = kv[2].trim()
        if (key === 'location') block.location = field(raw, raw, line, 'labelled')
        else if (key === 'collected' || key === 'sampled') block.collectedAt = field(raw, raw, line, 'labelled')
        else if (key === 'device') block.device = field(raw, raw, line, 'labelled')
        else {
          const n = raw.match(/[\d.,]+/)
          if (n && num(n[0]) != null) {
            const f = field(num(n[0])!, n[0], line, 'labelled')
            if (key === 'volume') block.volumeL = f
            else if (key.startsWith('flow')) block.flowLpm = f
            else block.durationMin = f
          }
        }
        continue
      }
      const taxonLine = trimmed.match(/^([A-Z][A-Za-z/\-.]+(?:\s[A-Za-z/\-.]+)*?)\s{2,}([\d,]+)(?:\s+([\d,]+))?$/)
      if (taxonLine) {
        const t: ReadTaxon = { name: field(taxonLine[1], taxonLine[1], line, 'labelled') }
        t.rawCount = field(num(taxonLine[2])!, taxonLine[2], line, 'labelled')
        if (taxonLine[3]) t.concentration = field(num(taxonLine[3])!, taxonLine[3], line, 'labelled')
        block.taxa.push(t)
        continue
      }
    }

    // Headings that only name the report type are read by typeFromText; everything else is listed.
    if (!/report|analysis|laboratory|lab\b|job\s*:|culturable/i.test(trimmed)) out.unreadLines.push(line)
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Optional AI reader. Off by default: nothing calls a model unless the caller passes a reader in.

export type AiSuggestion = { sampleId: string; field: string; value: string | number; sourceLine: string }
export interface LabReportAiReader { suggest(text: string, read: LabReportRead): Promise<AiSuggestion[]> }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** A number must appear as a whole number in the line ("15" is not found in "150"); text as written. */
function quotedIn(line: string, quoted: string, numeric: boolean) {
  if (!numeric) return line.includes(quoted)
  return new RegExp(`(?<![\\d.,])${escapeRe(quoted)}(?![\\d.,]*\\d)`).test(line)
}

const AI_FIELDS = new Set(['location', 'collectedAt', 'volumeL', 'flowLpm', 'durationMin', 'device', 'resultText', 'totalConcentration'])
const NUMERIC = new Set(['volumeL', 'flowLpm', 'durationMin', 'totalConcentration'])

/** Fills only fields the parser left empty, and only with values quoted from a real line of the text. */
export async function applyAiReader(text: string, read: LabReportRead, ai: LabReportAiReader): Promise<LabReportRead> {
  const next: LabReportRead = { ...read, samples: read.samples.map(s => ({ ...s, taxa: [...s.taxa] })), aiUsed: true, dropped: [...read.dropped] }
  const realLines = new Set(text.split('\n'))
  for (const sug of await ai.suggest(text, read)) {
    const drop = (reason: string) => next.dropped.push({ sampleId: sug.sampleId, field: sug.field, reason })
    const s = next.samples.find(x => x.id.value === sug.sampleId)
    if (!s) { drop('no such sample in the report'); continue }
    if (!AI_FIELDS.has(sug.field)) { drop('field not open to the AI reader'); continue }
    if ((s as Record<string, unknown>)[sug.field] != null) { drop('the parser already read this field'); continue }
    if (!realLines.has(sug.sourceLine)) { drop('the quoted line is not in the report'); continue }
    const quoted = String(sug.value)
    if (!quotedIn(sug.sourceLine, quoted, NUMERIC.has(sug.field))) { drop('the value is not in the quoted line'); continue }
    const value = NUMERIC.has(sug.field) ? num(quoted) : quoted
    if (value == null) { drop('not a number'); continue }
    ;(s as Record<string, unknown>)[sug.field] = field(value, quoted, sug.sourceLine, 'ai')
  }
  return next
}

// ---------------------------------------------------------------------------------------------
// Conversion to engine samples. Unread fields stay empty so the checks report them.

const OUTDOOR_WORDS = /\b(outdoor|outside|exterior|ambient)\b/i

/** "2026-11-15 09:10" becomes "2026-11-15T09:10". No time zone is added, because none was recorded. */
const toIsoLike = (raw: string) => raw.replace(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/, '$1T$2')

export function toSamples(read: LabReportRead, opts: { jobRef: string; sourceRef?: string }): Sample[] {
  const out: Sample[] = []
  for (const r of read.samples) {
    if (!r.type) continue // the sample type is not stated anywhere in the report; it is not guessed
    const unit = r.type.value === 'air-culturable-impaction' ? 'CFU/m3' : 'spores/m3'
    const taxa: TaxonResult[] = r.taxa.map(t => ({ name: t.name.value, rawCount: t.rawCount?.value, concentration: t.concentration?.value, unit }))
    out.push({
      id: r.id.value,
      jobRef: opts.jobRef,
      type: r.type.value,
      setting: r.location && OUTDOOR_WORDS.test(r.location.value) ? 'outdoor' : 'indoor',
      location: r.location?.value ?? '',
      collectedAt: r.collectedAt ? toIsoLike(r.collectedAt.value) : '',
      phase: 'unlabelled',
      device: r.device?.value,
      flowLpm: r.flowLpm?.value,
      durationMin: r.durationMin?.value,
      volumeL: r.volumeL?.value,
      chainOfCustody: { receivedByLab: read.lab.name?.value, receivedAt: read.lab.receivedAt ? toIsoLike(read.lab.receivedAt.value) : undefined },
      lab: {
        name: read.lab.name?.value,
        accreditationBody: read.lab.accreditationBody?.value,
        accreditationNumber: read.lab.accreditationNumber?.value,
        // An accreditation number does not show that this method is in the lab's scope.
        methodAccredited: 'unknown',
        labSampleId: r.id.value,
        analysisMethod: read.lab.analysisMethod?.value,
      },
      results: { taxa },
      sourceRecordRefs: opts.sourceRef ? [opts.sourceRef] : undefined,
    })
  }
  return out
}
