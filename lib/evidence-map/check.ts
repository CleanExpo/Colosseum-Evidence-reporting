// Evidence map (UNI-3607): the checks every map must meet before anything is written from it.
//
// "error" means the map cannot be used: a quote that is not there, a wrong line, a wrong sum, an answer with nothing
// behind it, expected evidence nobody looked for. "review" means a person or a second AI must read the sentence beside
// its source, because a program can see the risk but cannot decide it. No review item is ever cleared by this file.
import { FACTS } from '../evidence-factory/facts'
import { findHits } from '../wording-guard.mjs'
import { calculate, sumIsRight } from './arithmetic'
import { EXPECTED, expectedEvidence } from './expected'
import { dependencies, restingStatements } from './links'
import { locateQuote, type EvidenceRecord } from './records'
import type { EvidenceMap, MapNode } from './types'

export type IssueCode =
  | 'duplicate-id' | 'unknown-reference' | 'circular' | 'unknown-record' | 'quote-not-found' | 'wrong-line' | 'wrong-sum' | 'unreadable-sum'
  | 'nothing-behind-it' | 'one-sided-conflict' | 'incomplete-gap' | 'not-labelled-possible' | 'no-answer' | 'levels-missing'
  | 'verdict-wording' | 'expected-evidence-not-addressed' | 'sample-field-unsourced' | 'page-without-text'
  | 'stronger-than-quote' | 'absence-as-fact' | 'number-not-in-source' | 'unsupported-role' | 'pronoun' | 'samples-complete' | 'sum-not-given'
export type Issue = { severity: 'error' | 'review'; code: IssueCode; where: string; message: string }

const HEDGE = /\b(could|may|might|about|around|approx\w*|roughly|possibly|probably|likely|seems?|appears?|appeared|think|thinks|believes?|reckons?)\b/i
const SAID = /\b(says?|said|states?|stated|told|reports?|reported|according to|describes?|described|estimates?|estimated)\b/i
const NOT_DONE = /\b(?:was|were|is|are|has been|have been) (?:not|never) (?:tested|checked|measured|inspected|sampled|dried|cleaned|repaired|approved|paid|taken|done)\b/i
const ROLES = /\b(officer|manager|director|owner|tenant|resident|plumber|electrician|supervisor|technician|inspector|assessor|engineer|hygienist|contractor|builder|analyst)\b/gi
const PRONOUN = /\b(he|she|his|hers?|him|himself|herself)\b/i
const NUMBERS = /\d[\d,]*(?:\.\d+)?/g
const toNumber = (s: string) => Number(s.replace(/,/g, ''))

/** Text written by the researcher, as opposed to quoted from a record. */
const ownWords = (n: MapNode): string[] => {
  switch (n.kind) {
    case 'conflict': case 'clarification': return [n.text, n.why]
    case 'gap': return [n.text, n.ask, n.because]
    default: return [n.text]
  }
}

export function checkMap(records: readonly EvidenceRecord[], map: EvidenceMap): Issue[] {
  const out: Issue[] = []
  const add = (severity: Issue['severity'], code: IssueCode, where: string, message: string) => out.push({ severity, code, where, message })
  const recordByRef = new Map(records.map(r => [r.ref, r]))
  const byId = new Map<string, MapNode>()
  for (const n of map.nodes) {
    if (byId.has(n.id) || recordByRef.has(n.id)) add('error', 'duplicate-id', n.id, 'This id is used more than once.')
    byId.set(n.id, n)
  }
  const allText = records.flatMap(r => r.pages.flatMap(p => p.lines)).join('\n')
  const rests = new Map(map.nodes.map(n => [n.id, restingStatements(map, n.id)]))

  for (const r of records) for (const p of r.pagesWithoutText) {
    add('review', 'page-without-text', r.ref, `Page ${p} has no readable text. It may be a scan or a photo, and nothing on it has been read.`)
  }

  for (const n of map.nodes) {
    for (const d of dependencies(n)) if (!byId.has(d.id)) add('error', 'unknown-reference', n.id, `Points to ${d.id}, which is not in the map.`)

    if (n.kind === 'statement' || n.kind === 'steering') {
      const record = recordByRef.get(n.source.record)
      if (!record) add('error', 'unknown-record', n.id, `Record ${n.source.record} was not supplied.`)
      else {
        const places = locateQuote(record, n.quote)
        const { page, line, endLine } = n.source
        if (!places.length) add('error', 'quote-not-found', n.id, `These words are not in ${record.ref}: "${n.quote.slice(0, 80)}"`)
        else if (!places.some(p => p.page === page && p.line === line && (p.endLine ?? p.line) === (endLine ?? line))) {
          const p = places[0]
          add('error', 'wrong-line', n.id, `The quote is on page ${p.page}, line ${p.line} of ${record.ref}, not page ${page}, line ${line}.`)
        }
      }
    }
    if (n.kind === 'statement') {
      const hedge = n.quote.match(HEDGE)
      if (hedge && !HEDGE.test(n.text) && !SAID.test(n.text)) add('review', 'stronger-than-quote', n.id, `The record says "${hedge[0]}" and the statement does not. Check it is no stronger than its source.`)
      // The whole record counts, because a date is often given once in its heading.
      const inRecord = new Set((`${n.quote}\n${recordByRef.get(n.source.record)?.pages.flatMap(p => p.lines).join('\n') ?? ''}`.match(NUMBERS) ?? []).map(toNumber))
      for (const m of new Set(n.text.match(NUMBERS) ?? [])) {
        if (!inRecord.has(toNumber(m))) add('review', 'number-not-in-source', n.id, `${m} is in the statement but not in ${n.source.record}.`)
      }
    }
    if (n.kind === 'calculated') {
      if (!rests.get(n.id)!.length) add('error', 'nothing-behind-it', n.id, 'No statement stands behind this working.')
      for (const s of n.sums ?? []) {
        const right = sumIsRight(s)
        if (right === null) add('error', 'unreadable-sum', n.id, `"${s.expression}" is not a plain sum.`)
        else if (!right) add('error', 'wrong-sum', n.id, `${s.expression} is ${calculate(s.expression)}, not ${s.equals}.`)
      }
      if (!n.sums?.length && /\d\s*[-+*/x×=]\s*\$?\d/.test(n.working)) add('review', 'sum-not-given', n.id, 'The working holds a sum the program was not given, so it has not been checked.')
    }
    if (n.kind === 'conflict' && new Set(n.between.flatMap(id => rests.get(id) ?? [])).size < 2) add('error', 'one-sided-conflict', n.id, 'A conflict needs at least two statements.')
    if (n.kind === 'gap' && ![n.ask, n.holder, n.because].every(s => s.trim())) add('error', 'incomplete-gap', n.id, 'A gap needs a question, a likely holder and why it matters.')
    if (n.kind === 'explanation' && !/^possible, not proven:/i.test(n.text)) add('error', 'not-labelled-possible', n.id, 'An explanation must start "Possible, not proven:".')
    if (n.kind === 'answer') {
      if (byId.get(n.question)?.kind !== 'question') add('error', 'unknown-reference', n.id, `${n.question} is not a question.`)
      const firm = n.restsOn.some(id => ['statement', 'calculated', 'conflict', 'clarification'].includes(byId.get(id)?.kind ?? '') && rests.get(id)!.length > 0)
      if (n.status !== 'cannot-be-determined' && !firm) add('error', 'nothing-behind-it', n.id, 'No statement or sum stands behind this answer.')
      if (n.status !== 'shown' && !n.missing.length) add('error', 'incomplete-gap', n.id, 'An answer that is not fully shown must name what is missing.')
      for (const h of findHits(n.text)) add('error', 'verdict-wording', n.id, h)
    }
    if (n.kind === 'question' && n.level === 0) {
      if (!map.nodes.some(a => a.kind === 'answer' && a.question === n.id)) add('error', 'no-answer', n.id, 'This question has no answer in the map.')
      const levels = new Set(map.nodes.flatMap(q => q.kind === 'question' && q.level > 0 && rootQuestion(byId, q.id) === n.id ? [q.level] : []))
      const missing = [1, 2, 3, 4, 5].filter(l => !levels.has(l as 1))
      if (missing.length) add('review', 'levels-missing', n.id, `Levels not taken: ${missing.join(', ')}. Confirm a record settles this plainly and nothing disagrees.`)
    }

    for (const text of ownWords(n)) {
      if (n.kind !== 'statement' && n.kind !== 'steering') {
        const nd = text.match(NOT_DONE)
        if (nd) add('review', 'absence-as-fact', n.id, `"${nd[0]}" may only mean that no record shows it.`)
      }
      if (n.kind === 'check') continue
      const pronoun = text.match(PRONOUN)
      if (pronoun) add('review', 'pronoun', n.id, `"${pronoun[0]}": use the name, or check the record says so.`)
      for (const role of new Set((text.match(ROLES) ?? []).map(r => r.toLowerCase()))) {
        if (!new RegExp(`\\b${role}s?\\b`, 'i').test(allText)) add('review', 'unsupported-role', n.id, `No record uses the word "${role}".`)
      }
    }
  }

  for (const id of circular(map, byId)) add('error', 'circular', id, 'This item ends up resting on itself.')

  const covered = new Set(map.nodes.flatMap(n => (n.kind === 'statement' || n.kind === 'gap') ? n.covers ?? [] : []))
  for (const id of covered) if (!EXPECTED.some(e => e.id === id)) add('error', 'unknown-reference', id, 'This is not an expected-evidence item.')
  for (const item of expectedEvidence(records)) if (!covered.has(item.id)) {
    const { record, page, line } = item.raisedAt
    add('error', 'expected-evidence-not-addressed', item.id, `${record} page ${page} line ${line} mentions "${item.words}". Show where the records give ${item.expect}, or name it as missing.`)
  }

  for (const { sample, fieldSources } of map.samples ?? []) {
    for (const key of Object.keys(sample) as Array<keyof typeof sample>) {
      if (key === 'id' || key === 'jobRef' || key === 'sourceRecordRefs' || sample[key] === undefined) continue
      const ids = fieldSources[key] ?? []
      if (!ids.some(id => rests.get(id)?.length)) add('error', 'sample-field-unsourced', sample.id, `No statement stands behind the sample's ${key}.`)
    }
  }
  for (const [key, fact] of Object.entries(map.jobFacts ?? {})) {
    if (!(key in FACTS)) add('error', 'unknown-reference', key, 'The checks have no fact by this name.')
    if (!fact.from.some(id => rests.get(id)?.length)) add('error', 'sample-field-unsourced', key, 'No statement stands behind this job fact.')
  }
  if (map.samples?.length) add('review', 'samples-complete', map.jobRef, 'Confirm every sample in the records is mapped. The checks treat one left out as not recorded.')
  return out
}

function rootQuestion(byId: Map<string, MapNode>, id: string): string | null {
  const seen = new Set<string>()
  for (let at: string | null = id; at && !seen.has(at);) {
    seen.add(at)
    const n = byId.get(at)
    if (n?.kind !== 'question') return null
    if (n.parent === null) return at
    at = n.parent
  }
  return null
}

function circular(map: EvidenceMap, byId: Map<string, MapNode>): string[] {
  const state = new Map<string, 'open' | 'done'>(), bad = new Set<string>()
  const visit = (id: string) => {
    if (state.get(id) === 'done') return
    if (state.get(id) === 'open') { bad.add(id); return }
    state.set(id, 'open')
    const n = byId.get(id)
    if (n) for (const d of dependencies(n)) visit(d.id)
    state.set(id, 'done')
  }
  for (const n of map.nodes) visit(n.id)
  return [...bad]
}

export class MapRefusedError extends Error {
  constructor(readonly issues: readonly Issue[]) {
    super(`The evidence map has ${issues.length} error${issues.length === 1 ? '' : 's'}:\n${issues.map(i => `${i.where} (${i.code}): ${i.message}`).join('\n')}`)
    this.name = 'MapRefusedError'
  }
}

/** Throws on any error. Returns the items a reader still has to judge. */
export function assertMap(records: readonly EvidenceRecord[], map: EvidenceMap): Issue[] {
  const issues = checkMap(records, map)
  const errors = issues.filter(i => i.severity === 'error')
  if (errors.length) throw new MapRefusedError(errors)
  return issues
}
