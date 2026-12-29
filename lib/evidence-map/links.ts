// Evidence map (UNI-3607): links between nodes, worked out from the nodes themselves.
import type { EvidenceMap, MapLink, MapNode } from './types'

/** Ids of other nodes this node depends on, with the label for each link. Direction is always evidence to conclusion. */
export function dependencies(n: MapNode): Array<{ id: string; label: MapLink['label'] }> {
  const as = (label: MapLink['label'], ids: readonly string[]) => ids.map(id => ({ id, label }))
  switch (n.kind) {
    case 'calculated': return as('calculated', n.from)
    case 'conflict': return as('disputed', n.between)
    case 'clarification': return as('clarified', n.between)
    case 'explanation': return [...as('possible', n.fits), ...as('against', n.against)]
    case 'question': return n.parent ? as('step', [n.parent]) : []
    case 'answer': return [...as('step', [n.question]), ...as('supports', n.restsOn), ...as('missing', n.missing)]
    case 'check': return as('checked', n.restsOn)
    default: return []
  }
}

/** All links, including each record to the statements taken from it. */
export const deriveLinks = (map: EvidenceMap): MapLink[] => map.nodes.flatMap(n => [
  ...(n.kind === 'statement' || n.kind === 'steering' ? [{ from: n.source.record, to: n.id, label: 'stated' as const }] : []),
  ...dependencies(n).map(d => ({ from: d.id, to: n.id, label: d.label })),
])

/** The statements a node finally rests on. Links that count against it are left out. */
export function restingStatements(map: EvidenceMap, id: string): string[] {
  const byId = new Map(map.nodes.map(n => [n.id, n]))
  const seen = new Set<string>(), out = new Set<string>()
  const visit = (at: string) => {
    if (seen.has(at)) return
    seen.add(at)
    const n = byId.get(at)
    if (!n) return
    if (n.kind === 'statement' || n.kind === 'steering') { out.add(at); return }
    for (const d of dependencies(n)) if (!['against', 'missing', 'step'].includes(d.label)) visit(d.id)
  }
  visit(id)
  return [...out]
}
