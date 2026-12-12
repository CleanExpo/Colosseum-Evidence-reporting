import { idNumber, recordId } from '@/lib/ids'
// UNI-3904: two rules that keep a tab's saves honest.
// 1. One save at a time. A save asked for while another is in flight runs once, after it, from the latest state.
//    So a 409 is always judged against the list of items this tab has really saved.
// 2. Every renumbering is remembered. Anything that still holds an old number (an open edit window, a screen key)
//    looks it up here, so its save lands on the renumbered item instead of matching nothing.

export function serialFlusher(run: () => Promise<void>): () => Promise<void> {
  let busy = false
  let again = false
  const drain = async (): Promise<void> => {
    busy = true
    try {
      await run()
    } finally {
      busy = false
      if (again) { again = false; void drain() }
    }
  }
  return () => {
    if (busy) { again = true; return Promise.resolve() }
    return drain()
  }
}

export type IdMap = Record<string, string>
// current: every number this tab ever used -> the item's number now. first: the item's number now -> its first number.
type Track = { current: IdMap; first: IdMap }
export type Renames = { jobs: Track; findings: Track; records: Track }
export const emptyRenames = (): Renames => ({ jobs: { current: {}, first: {} }, findings: { current: {}, first: {} }, records: { current: {}, first: {} } })

function add(prev: Track, moves: IdMap): Track {
  const current: IdMap = {}
  for (const [from, to] of Object.entries(prev.current)) current[from] = moves[to] ?? to
  for (const [from, to] of Object.entries(moves)) current[from] = to
  const first: IdMap = { ...prev.first }
  for (const [from, to] of Object.entries(moves)) { first[to] = prev.first[from] ?? from; delete first[from] }
  return { current, first }
}

export function addRenames(prev: Renames, jobs: IdMap, findings: IdMap, records: IdMap = {}): Renames {
  return { jobs: add(prev.jobs, jobs), findings: add(prev.findings, findings), records: add(prev.records, records) }
}

export const resolveId = (t: Track, id: string): string => t.current[id] ?? id
export const originOf = (t: Track, id: string): string => t.first[id] ?? id

// 3. Only the save may name a job the server has not confirmed. Upload, export and AI draft ask here first: a job
//    number counts only once a save from this tab has stored it (and after a 409, only under its new number).
//    Otherwise a file, an export or a draft could be filed under another tab's job with the same number.
export function confirmedRef(confirmed: ReadonlySet<string>, renames: Renames, id: string): string | null {
  const now = resolveId(renames.jobs, id)
  return confirmed.has(now) ? now : null
}

// 4. A record number counts only once a save from this tab created it (and after a 409, only under its new number).
//    An upload fills a record row, so it waits for both its job and its own record: it can then only ever fill a
//    row this tab created, never one another tab saved under the same number.
export function confirmedRecord(confirmed: ReadonlySet<string>, renames: Renames, id: string): string | null {
  const now = resolveId(renames.records, id)
  return confirmed.has(now) ? now : null
}

// keys: the server-made upload key of each record row a save from this tab created (record number -> key).
export type Confirmed = { jobs: ReadonlySet<string>; records: ReadonlySet<string>; keys: ReadonlyMap<string, string> }

// 5. An upload error never removes a record: the reply may have been lost after the server stored the file, and a
//    removal would then delete stored evidence on the next save. The upload stays unconfirmed with its file kept
//    for a retry. A retry answered with record_has_file means this tab's own confirmed record already holds a
//    file, so the first upload was stored (the upload route never lets a second file replace it).
export function uploadOutcome(error: unknown): 'stored' | 'unconfirmed' {
  const e = error as { status?: number; code?: string } | undefined
  return e?.status === 409 && e.code === 'record_has_file' ? 'stored' : 'unconfirmed'
}

// An upload goes only with its record's server-made key, so it can only fill the row this tab's save created, even
// if that number is later freed and taken again (UNI-3904).
export function splitUploads<T extends { id: string; jobId: string }>(pending: T[], confirmed: Confirmed, renames: Renames): { ready: (T & { jobRef: string; ref: string; key: string })[]; waiting: T[] } {
  const ready: (T & { jobRef: string; ref: string; key: string })[] = [], waiting: T[] = []
  for (const u of pending) {
    const jobRef = confirmedRef(confirmed.jobs, renames, u.jobId)
    const ref = confirmedRecord(confirmed.records, renames, u.id)
    const key = ref ? confirmed.keys.get(ref) : undefined
    if (jobRef && ref && key) ready.push({ ...u, jobRef, ref, key }); else waiting.push(u)
  }
  return { ready, waiting }
}

// 6. A tab never reuses a record number. A queued or failed upload holds its record's number; if a delete freed that
//    number and a new record took it, a retry would attach the old file to the new record. New numbers therefore
//    continue above every number this tab has used (the high-water mark), deleted ones included.
export function nextRecordIds(high: number, records: { id: string }[], count: number): { ids: string[]; high: number } {
  let n = Math.max(high, 0, ...records.map(r => idNumber(r.id)))
  const ids = Array.from({ length: count }, () => recordId(++n))
  return { ids, high: n }
}

// 7. Deleting a record cancels its queued or failed upload, whichever number the upload still holds.
export function dropUploadsFor<T extends { id: string }>(list: T[], renames: Renames, id: string): T[] {
  return list.filter(u => resolveId(renames.records, u.id) !== id)
}
