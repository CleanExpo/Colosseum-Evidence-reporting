// Evidence map (UNI-3607): runs the evidence factory's checks on the samples in a map and adds the results to it.
//
// Only fields with a statement behind them reach the checks (check.ts refuses the rest), so a check never rests on a
// guess. A departure keeps the factory's own words. A question it raises becomes a gap about the mapped sample record:
// it says the fact was not found there, not that nobody ever recorded it.
import { FACTS, runEvidenceFactory, type FactoryResult, type Jurisdiction } from '../evidence-factory'
import type { IntegrityJob } from '../integrity/sample'
import { assertMap } from './check'
import type { EvidenceRecord } from './records'
import type { CheckNode, EvidenceMap, GapNode } from './types'

export type ConnectOptions = { jurisdiction: Jurisdiction; job?: Omit<IntegrityJob, 'ref'> }
export type Connected = { map: EvidenceMap; result: FactoryResult | null }

const list = (ids: readonly string[]) => ids.length < 2 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`

export function connectChecks(records: readonly EvidenceRecord[], map: EvidenceMap, options: ConnectOptions): Connected {
  assertMap(records, map)
  const mapped = map.samples ?? []
  if (!mapped.length) return { map, result: null }
  const jobFacts = Object.entries(map.jobFacts ?? {})
  const result = runEvidenceFactory({
    job: { ...options.job, ref: map.jobRef }, samples: mapped.map(m => m.sample), jurisdiction: options.jurisdiction,
    extras: { job: Object.fromEntries(jobFacts.map(([k, f]) => [k, f.value])) },
  })

  const sourcesOf = (ids: readonly string[]) => [...new Set(mapped.filter(m => !ids.length || ids.includes(m.sample.id)).flatMap(m => Object.values(m.fieldSources).flatMap(s => s ?? [])))]
  const checks = new Map<string, CheckNode>(), needs = new Map<string, Set<string>>()
  for (const f of result.findings) {
    if (f.reading !== 'departs-from-method' && f.reading !== 'cannot-be-determined') continue
    const id = `CHECK ${f.atomId} ${f.reading}`
    const sampleIds = [...(checks.get(id)?.sampleIds ?? []), ...(f.sampleId ? [f.sampleId] : [])]
    // The factory's own wording for a missing fact speaks for the whole record ("No volume is recorded"). All that is
    // known here is that the mapped facts do not hold it, so say that and list what is needed.
    for (const k of f.missingFacts) (needs.get(id) ?? needs.set(id, new Set()).get(id)!).add(FACTS[k]?.question ?? k)
    const statement = f.reading === 'departs-from-method' ? f.statement
      : `The mapped sample record does not settle this point: "${f.title}". Still needed: ${[...(needs.get(id) ?? [])].join(' ')}`
    checks.set(id, {
      id, kind: 'check', atomId: f.atomId, reading: f.reading, sampleIds,
      text: `${sampleIds.length ? `${list(sampleIds)}: ` : ''}${statement}`,
      restsOn: sampleIds.length ? sourcesOf(sampleIds) : [...new Set([...sourcesOf([]), ...jobFacts.flatMap(([, j]) => j.from)])], sourceIds: f.citations.map(c => c.sourceId),
    })
  }
  const gaps = result.questions.map((q): GapNode => ({
    id: `ASK ${q.fact}`, kind: 'gap', ask: q.question, holder: q.holder,
    text: `Not found in the mapped sample record${q.sampleIds.length ? ` for ${list(q.sampleIds)}` : ''}: ${q.question}`,
    because: `The answer would settle ${q.settles} check${q.settles === 1 ? '' : 's'}.`,
  }))
  const next = { ...map, nodes: [...map.nodes, ...checks.values(), ...gaps] }
  assertMap(records, next)
  return { map: next, result }
}
