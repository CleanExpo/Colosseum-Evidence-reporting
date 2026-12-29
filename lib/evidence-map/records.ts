// Evidence map (UNI-3607): records as pages and numbered lines, and finding an exact quote in them.
//
// Takes text that has already been extracted. A form feed starts a new page, which is what PDF text extractors write.
// A page with no text is reported, never skipped, so a scan cannot pass for a blank page.
import type { SourceRef } from './types'

export type RecordInput = { ref: string; title: string; text: string }
export type RecordPage = { page: number; lines: readonly string[] }
export type EvidenceRecord = { ref: string; title: string; pages: readonly RecordPage[]; pagesWithoutText: readonly number[] }

const squash = (s: string) => s.replace(/\s+/g, ' ').trim()

export function readRecords(inputs: readonly RecordInput[]): EvidenceRecord[] {
  const seen = new Set<string>()
  return inputs.map(({ ref, title, text }) => {
    if (!ref.trim()) throw new Error('A record has no reference')
    if (seen.has(ref)) throw new Error(`Record reference ${ref} is used twice`)
    seen.add(ref)
    const pageTexts = text.replace(/\r\n?/g, '\n').split('\f')
    // Extractors end the last page with a form feed; that is not another page.
    if (pageTexts.length > 1 && !pageTexts[pageTexts.length - 1].trim()) pageTexts.pop()
    const pages = pageTexts.map((t, i) => ({ page: i + 1, lines: t.split('\n') }))
    return { ref, title, pages, pagesWithoutText: pages.filter(p => !p.lines.some(l => l.trim())).map(p => p.page) }
  })
}

/** Every place the quote appears, word for word. Only runs of whitespace are ignored, so a quote may cross a line end. */
export function locateQuote(record: EvidenceRecord, quote: string): SourceRef[] {
  const wanted = squash(quote)
  if (!wanted) return []
  const found: SourceRef[] = []
  for (const { page, lines } of record.pages) {
    let joined = ''
    const starts: Array<{ at: number; line: number }> = []
    lines.forEach((raw, i) => {
      const line = squash(raw)
      if (!line) return
      if (joined) joined += ' '
      starts.push({ at: joined.length, line: i + 1 })
      joined += line
    })
    const lineAt = (at: number) => starts.filter(s => s.at <= at).at(-1)!.line
    for (let at = joined.indexOf(wanted); at !== -1; at = joined.indexOf(wanted, at + 1)) {
      const line = lineAt(at), endLine = lineAt(at + wanted.length - 1)
      found.push(endLine === line ? { record: record.ref, page, line } : { record: record.ref, page, line, endLine })
    }
  }
  return found
}
