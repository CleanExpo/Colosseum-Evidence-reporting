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

export type Confirmed = { jobs: ReadonlySet<string>; records: ReadonlySet<string> }

export function splitUploads<T extends { id: string; jobId: string }>(pending: T[], confirmed: Confirmed, renames: Renames): { ready: (T & { jobRef: string; ref: string })[]; waiting: T[] } {
  const ready: (T & { jobRef: string; ref: string })[] = [], waiting: T[] = []
  for (const u of pending) {
    const jobRef = confirmedRef(confirmed.jobs, renames, u.jobId)
    const ref = confirmedRecord(confirmed.records, renames, u.id)
    if (jobRef && ref) ready.push({ ...u, jobRef, ref }); else waiting.push(u)
  }
  return { ready, waiting }
}
