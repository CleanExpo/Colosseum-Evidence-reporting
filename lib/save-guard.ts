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
export type Renames = { jobs: Track; findings: Track }
export const emptyRenames = (): Renames => ({ jobs: { current: {}, first: {} }, findings: { current: {}, first: {} } })

function add(prev: Track, moves: IdMap): Track {
  const current: IdMap = {}
  for (const [from, to] of Object.entries(prev.current)) current[from] = moves[to] ?? to
  for (const [from, to] of Object.entries(moves)) current[from] = to
  const first: IdMap = { ...prev.first }
  for (const [from, to] of Object.entries(moves)) { first[to] = prev.first[from] ?? from; delete first[from] }
  return { current, first }
}

export function addRenames(prev: Renames, jobs: IdMap, findings: IdMap): Renames {
  return { jobs: add(prev.jobs, jobs), findings: add(prev.findings, findings) }
}

export const resolveId = (t: Track, id: string): string => t.current[id] ?? id
export const originOf = (t: Track, id: string): string => t.first[id] ?? id
