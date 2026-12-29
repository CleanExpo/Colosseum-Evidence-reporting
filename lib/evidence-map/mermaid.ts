// Evidence map (UNI-3607): a Mermaid picture of the parts a reader needs first: what disagrees, what is missing,
// what departs from the method, and which records each one comes from.
import { restingStatements } from './links'
import type { EvidenceMap, MapNode, NodeKind } from './types'

export const PICTURE_KINDS: readonly NodeKind[] = ['conflict', 'steering', 'check', 'gap']
const HEADING: Partial<Record<NodeKind, string>> = { conflict: 'Disputed', steering: 'Not followed', check: 'Check', gap: 'Missing' }

/** Record text can hold anything, so every character Mermaid or HTML could act on is written as a code. */
const safe = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/[^\p{L}\p{N} .,;:!?'’()$%+-]/gu, c => `#${c.codePointAt(0)};`)

export function toMermaid(map: EvidenceMap, kinds: readonly NodeKind[] = PICTURE_KINDS): string {
  const byId = new Map(map.nodes.map(n => [n.id, n]))
  const recordId = new Map<string, string>()
  const body: string[] = [], links: string[] = []
  const recordsBehind = (n: MapNode) => {
    return [...new Set(restingStatements(map, n.id).flatMap(id => { const s = byId.get(id); return s?.kind === 'statement' || s?.kind === 'steering' ? [s.source.record] : [] }))]
  }
  map.nodes.filter(n => kinds.includes(n.kind)).sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind)).forEach((n, i) => {
    body.push(`  n${i}["${safe(`${HEADING[n.kind] ?? n.kind}: ${n.text}`)}"]:::${n.kind}`)
    // A gap has no record of its own. Drawing every record its answer used would suggest a source for something absent.
    if (n.kind === 'gap') return
    for (const ref of recordsBehind(n)) {
      if (!recordId.has(ref)) recordId.set(ref, `r${recordId.size}`)
      links.push(`  ${recordId.get(ref)} --> n${i}`)
    }
  })
  return [
    'flowchart LR',
    ...[...recordId].map(([ref, id]) => `  ${id}[("${safe(ref)}")]`),
    ...body, ...links,
    '  classDef conflict fill:#fde8e8,stroke:#b42318,color:#111',
    '  classDef gap fill:#fff6db,stroke:#a15c00,color:#111',
    '  classDef steering fill:#f3f0ea,stroke:#57534e,color:#111',
    '  classDef check fill:#eef4e6,stroke:#4d7c0f,color:#111',
  ].join('\n') + '\n'
}
