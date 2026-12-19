// Primary-source gate for Colosseum IP evidence (UNI-4120).
//
// The rule: IP evidence comes from primary sources only. Anything an AI model states from memory
// is a lead, not evidence, and cannot enter ip-evidence/. This script is the one owner of that rule;
// CI runs it (`npm run check:ip-evidence`) and tests/unit/ip-evidence-check.test.mjs plants each bad
// case against it. The field shapes live in ip-evidence/schema.json, which this script reads; never
// copy them here.
//
// Layout it accepts:
//   ip-evidence/schema.json, ip-evidence/README.md
//   ip-evidence/<topic>/<id>.json              real items (filled by the pilot harvest)
//   ip-evidence/_fixtures/<topic>/<id>.json    fictional items, ids start "fx-"
//
// Usage: node scripts/check-ip-evidence.mjs [--root <dir>]
// Exit 0: every item passes. Exit 1: at least one violation. Exit 2: nothing was checked or the
// setup is broken (missing root, missing schema, zero items). An empty scan is never a pass.
//
// Each rule's test sits on one line tagged `rule:<name>`; scripts/unite/mutate-ip-evidence.mjs
// switches each one off in a copy and proves a test fails.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative, basename, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
export const SCHEMA_PATH = join(SCRIPT_DIR, '..', 'ip-evidence', 'schema.json')
export const DEFAULT_ROOT = join(SCRIPT_DIR, '..', 'ip-evidence')

// Source types that mean "an AI model said so". Named so the error says why, not just "not in enum".
const MODEL_SOURCE_TYPES = new Set(['model', 'llm', 'memory', 'ai', 'ai-model', 'chatbot', 'gpt', 'chatgpt', 'claude', 'gemini'])

// The IICRC standards may not be fed into AI tooling or reproduced (estate rule). No file in the store
// may name them: the body itself, or an S5xx standard number such as S500 or S520.
const BANNED_TEXT = [
  { name: 'standards body named', re: /\bIICRC\b/i },
  { name: 'standard number named', re: /\b(?:ANSI\s*\/\s*)?S\s?5\d{2}\b/ }
]

const ID_FORMATS = {
  doi: /^10\.\d{4,9}\/\S+$/,
  pmid: /^[1-9]\d{0,9}$/,
  patent: /^[A-Z]{2}\d{4,12}[A-Z]\d?$/,
  // An internal job reference: capitals, digits and hyphens, at least one digit, no spaces. A name or a
  // street address cannot pass because both need spaces or lower-case letters.
  'own-job-record': /^(?=[A-Z0-9-]*\d)[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/
}

// ---------- a small JSON Schema reader (the subset schema.json uses) ----------

function typeOf(v) {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number'
  return typeof v
}

export function validateAgainstSchema(schema, value, path = '') {
  const errs = []
  const at = path || '(item)'
  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type]
    const t = typeOf(value)
    const ok = allowed.includes(t) || (t === 'integer' && allowed.includes('number'))
    if (!ok) { errs.push(`${at}: expected ${allowed.join(' or ')}, got ${t}`); return errs } // rule:schema-type
  }
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${at}: "${value}" is not one of ${schema.enum.join(', ')}`) // rule:schema-enum
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) errs.push(`${at}: ${value.length} characters, minimum ${schema.minLength}`)
    if (schema.maxLength != null && value.length > schema.maxLength) errs.push(`${at}: ${value.length} characters, limit ${schema.maxLength}${path === 'statement' ? ' (a statement is a paraphrase; a long one is likely copied text)' : ''}`) // rule:max-length
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errs.push(`${at}: "${value}" does not match ${schema.pattern}`) // rule:schema-pattern
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) errs.push(`${at}: ${value} is below ${schema.minimum}`)
    if (schema.maximum != null && value > schema.maximum) errs.push(`${at}: ${value} is above ${schema.maximum}`)
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) errs.push(`${at}: ${value.length} entries, minimum ${schema.minItems}`) // rule:schema-min-items
    if (schema.maxItems != null && value.length > schema.maxItems) errs.push(`${at}: ${value.length} entries, maximum ${schema.maxItems}`)
    if (schema.items) value.forEach((v, i) => errs.push(...validateAgainstSchema(schema.items, v, `${at}[${i}]`))) // rule:schema-items
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required || []) {
      if (!(key in value)) errs.push(`${path ? path + '.' : ''}${key}: required field missing`) // rule:schema-required
    }
    const props = schema.properties || {}
    for (const [key, v] of Object.entries(value)) {
      const sub = path ? `${path}.${key}` : key
      if (props[key]) errs.push(...validateAgainstSchema(props[key], v, sub))
      else if (schema.additionalProperties === false) errs.push(`${sub}: field not allowed by the schema`) // rule:schema-additional
    }
  }
  return errs
}

// ---------- the store ----------

export function normaliseStatement(s) {
  return String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

function isRealDate(s) {
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

// Checks one parsed item. `where` says which folder it sits in; returns a list of error strings.
export function checkItem(item, schema, where) {
  const errs = []
  if (typeOf(item) !== 'object') return ['not a JSON object']
  const src = item.source

  // Source type first, so a model-sourced item is named as such rather than as a schema miss.
  if (typeOf(src) !== 'object' || src.type == null || src.type === '') {
    errs.push('source.type is missing: every item needs a primary source') // rule:source-type-missing
  } else if (MODEL_SOURCE_TYPES.has(String(src.type).trim().toLowerCase())) {
    errs.push(`source.type "${src.type}" is an AI model or memory; that is a lead, not evidence`) // rule:source-type-model
  }

  errs.push(...validateAgainstSchema(schema, item)) // rule:schema

  if (typeOf(src) === 'object' && typeof src.id === 'string') {
    const fmt = ID_FORMATS[src.type]
    if (src.type === 'doi' && !fmt.test(src.id)) errs.push(`source.id "${src.id}" is not a well-formed DOI (10.<registrant>/<suffix>, no https:// prefix)`) // rule:doi-format
    if (src.type === 'pmid' && !fmt.test(src.id)) errs.push(`source.id "${src.id}" is not a PMID (digits only)`) // rule:pmid-format
    if (src.type === 'patent' && !fmt.test(src.id)) errs.push(`source.id "${src.id}" is not a patent number with kind code (e.g. AU2019123456A1)`) // rule:patent-format
    if (src.type === 'own-job-record' && !fmt.test(src.id)) errs.push(`source.id "${src.id}" must be a job ID (capitals, digits, hyphens), never a name or address`) // rule:job-record-id
  }
  if (typeOf(src) === 'object') {
    const hasUrl = typeof src.url === 'string' && src.url.length > 0
    if (src.type === 'own-job-record' && hasUrl) errs.push('source.url must be absent or null for an own-job-record; job records are private') // rule:job-record-url
    if (src.type && src.type !== 'own-job-record' && !hasUrl) errs.push(`source.url is required for a ${src.type} source`) // rule:url-required
    if (src.type === 'doi' && hasUrl && typeof src.id === 'string' && src.url !== `https://doi.org/${src.id}`) errs.push(`source.url must be https://doi.org/${src.id}`) // rule:doi-url
    if (src.type === 'pmid' && hasUrl && typeof src.id === 'string' && !new RegExp(`^https://pubmed\\.ncbi\\.nlm\\.nih\\.gov/${src.id}/?$`).test(src.url)) errs.push(`source.url must be https://pubmed.ncbi.nlm.nih.gov/${src.id}/`) // rule:pmid-url
  }

  // Australian and New Zealand first (Phill, 19/12/2026): a source from elsewhere must say how it applies here.
  if (item.jurisdiction === 'international' && !(typeof item.jurisdiction_note === 'string' && item.jurisdiction_note.trim())) {
    errs.push('jurisdiction is "international" but jurisdiction_note is missing: say how it applies in AU and NZ, or "not yet checked for AU/NZ"') // rule:intl-note
  }

  // Cross-check by more than one model family (Phill, 19/12/2026): at least two distinct families and at
  // least one that is not Claude, unless a human reviewer is one of the entries.
  if (Array.isArray(item.verified_by)) {
    const families = new Set(item.verified_by.map(v => v && typeof v === 'object' ? v.family : undefined).filter(f => typeof f === 'string'))
    if (!families.has('human')) {
      if (families.size < 2) errs.push(`verified_by has ${families.size} model family (${[...families].join(', ') || 'none'}); at least 2 distinct families are required unless a human reviewer is listed`) // rule:families-two
      if (![...families].some(f => f !== 'claude')) errs.push('verified_by has no non-Claude family; one model family may not check its own work alone') // rule:families-non-claude
    }
    item.verified_by.forEach((v, i) => {
      if (v && typeof v.at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.at)) {
        if (!isRealDate(v.at)) errs.push(`verified_by[${i}].at "${v.at}" is not a real date`) // rule:entry-date-real
        else if (v.at > new Date().toISOString().slice(0, 10)) errs.push(`verified_by[${i}].at "${v.at}" is in the future`) // rule:entry-date-future
      }
    })
  }

  if (typeof item.verified_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.verified_at)) {
    if (!isRealDate(item.verified_at)) errs.push(`verified_at "${item.verified_at}" is not a real date`) // rule:date-real
    else if (item.verified_at > new Date().toISOString().slice(0, 10)) errs.push(`verified_at "${item.verified_at}" is in the future`) // rule:date-future
  }

  if (typeof item.id === 'string') {
    if (where.file !== `${item.id}.json`) errs.push(`file is named ${where.file} but id is "${item.id}"`) // rule:file-name
    if (where.fixture && !item.id.startsWith('fx-')) errs.push(`fixture id "${item.id}" must start with "fx-"`) // rule:fixture-prefix
    if (!where.fixture && item.id.startsWith('fx-')) errs.push(`id "${item.id}" starts with "fx-" but sits outside _fixtures/`) // rule:fixture-prefix-real
  }
  if (typeof item.topic === 'string' && item.topic !== where.topic) errs.push(`topic "${item.topic}" does not match its folder "${where.topic}"`) // rule:topic-folder
  return errs
}

export function checkStore(root, schemaPath = SCHEMA_PATH) {
  if (!existsSync(root) || !statSync(root).isDirectory()) return { setupError: `root ${root} does not exist` }
  if (!existsSync(schemaPath)) return { setupError: `schema ${schemaPath} does not exist` }
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'))
  const errors = []
  const items = []
  const seen = new Map()

  for (const abs of walk(root)) {
    const rel = relative(root, abs).split(/[\\/]/).join('/')
    const text = readFileSync(abs, 'utf8')
    for (const b of BANNED_TEXT) {
      const m = text.match(b.re)
      if (m) errors.push(`${rel}: ${b.name} ("${m[0]}"); standard text and its numbers stay out of the evidence store`) // rule:banned-text
    }
    if (rel === 'schema.json' || rel === 'README.md') continue

    const parts = rel.split('/')
    const fixture = parts[0] === '_fixtures'
    const tail = fixture ? parts.slice(1) : parts
    if (tail.length !== 2 || !rel.endsWith('.json')) {
      errors.push(`${rel}: unexpected file; items go in <topic>/<id>.json or _fixtures/<topic>/<id>.json`) // rule:unexpected-file
      continue
    }
    const where = { topic: tail[0], file: tail[1], fixture }
    let item
    try { item = JSON.parse(text) } catch (e) { errors.push(`${rel}: not valid JSON (${e.message})`); continue }
    const errs = checkItem(item, schema, where)
    for (const e of errs) errors.push(`${rel}: ${e}`)

    if (item && typeof item === 'object' && item.source && typeof item.source.id === 'string' && typeof item.statement === 'string') {
      const key = `${String(item.source.type)}|${item.source.id.trim().toLowerCase()}|${normaliseStatement(item.statement)}`
      if (seen.has(key)) errors.push(`${rel}: duplicate of ${seen.get(key)} (same source id and statement)`) // rule:duplicate
      else seen.set(key, rel)
    }
    items.push({ rel, topic: where.topic, fixture, gem: item && item.in_model_baseline === false, jurisdiction: item && item.jurisdiction })
  }
  return { errors, items }
}

export function summarise(items) {
  const rows = new Map()
  for (const it of items) {
    const key = `${it.fixture ? '_fixtures/' : ''}${it.topic}`
    const r = rows.get(key) || { items: 0, gems: 0, au: 0, nz: 0, intl: 0 }
    r.items++
    if (it.gem) r.gems++
    // AU and NZ count only what applies there. International items are counted apart: they apply only once
    // their jurisdiction_note says how.
    if (it.jurisdiction === 'AU' || it.jurisdiction === 'AU+NZ') r.au++
    if (it.jurisdiction === 'NZ' || it.jurisdiction === 'AU+NZ') r.nz++
    if (it.jurisdiction === 'international') r.intl++
    rows.set(key, r)
  }
  return rows
}

function main(argv) {
  let root = DEFAULT_ROOT
  const i = argv.indexOf('--root')
  if (i >= 0) {
    if (!argv[i + 1]) { console.error('usage: check-ip-evidence.mjs [--root <dir>]'); return 2 }
    root = argv[i + 1]
  }
  const res = checkStore(root)
  if (res.setupError) { console.error(`check:ip-evidence: ${res.setupError}`); return 2 }
  const { errors, items } = res

  const real = items.filter(x => !x.fixture)
  const fx = items.filter(x => x.fixture)
  console.log(`IP evidence store: ${basename(root)} (${items.length} item(s): ${real.length} real, ${fx.length} fictional fixture)`)
  console.log('topic                              items   gems     AU     NZ   intl   (gems: not in model baseline)')
  for (const [topic, r] of [...summarise(items)].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`${topic.padEnd(34)} ${[r.items, r.gems, r.au, r.nz, r.intl].map((n, i) => String(n).padStart(i ? 6 : 5)).join(' ')}`)
  }
  console.log(`total real gems: ${real.filter(x => x.gem).length}`)

  if (errors.length) {
    console.error(`\ncheck:ip-evidence FAILED: ${errors.length} violation(s)`)
    for (const e of errors) console.error(`  - ${e}`)
    return 1
  }
  if (items.length === 0) { console.error('check:ip-evidence: zero items checked; an empty scan is not a pass'); return 2 }
  console.log('check:ip-evidence ok')
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)))
