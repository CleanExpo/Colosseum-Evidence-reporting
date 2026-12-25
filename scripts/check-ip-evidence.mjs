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
// This file is a command, not a module: it always runs its check when started. It used to run only when
// its start path matched its real path, so a symlinked path (macOS temp folders) exited 0 having checked
// nothing. Do not import it and do not add a start-path test back.
//
// Each rule's test sits on one line tagged `rule:<name>`; scripts/unite/mutate-ip-evidence.mjs
// switches each one off in a copy and proves a test fails.

import { readFileSync, readdirSync, statSync, lstatSync, existsSync } from 'node:fs'
import { join, relative, basename, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SCHEMA_PATH = join(SCRIPT_DIR, '..', 'ip-evidence', 'schema.json')
const DEFAULT_ROOT = join(SCRIPT_DIR, '..', 'ip-evidence')

// Source types that mean "an AI model said so". Named so the error says why, not just "not in enum".
const MODEL_SOURCE_TYPES = new Set(['model', 'llm', 'memory', 'ai', 'ai-model', 'chatbot', 'gpt', 'chatgpt', 'claude', 'gemini'])

// The IICRC standards may not be fed into AI tooling or reproduced (estate rule). No file in the store
// may name them: the body itself, or an S5xx standard number such as S500 or S520, however it is typed.
// The patterns run on text that foldText() has normalised, and what sits between the characters does not
// matter: spaces, line breaks, hyphens, stops and slashes, any number of them. Only marks that make
// "S = 500" or "S5, 20 samples" ordinary text (= < > , ; and brackets) break a match.
// Commas and brackets do not break the body's initials, or the S from its first digit: "S (520)" is the number.
// Known limit: a number written in words.
const GAP = String.raw`[^\p{L}\p{N}=<>,;()]*`
const LEAD = String.raw`[^\p{L}\p{N}=<>]*`
const BANNED_TEXT = [
  { name: 'standards body named', re: new RegExp(['I', 'I', 'C', 'R', 'C'].join(LEAD), 'iu') },
  // The full name is read on the letters alone, so nothing between or inside its words can split it.
  { name: 'standards body named', lettersOnly: true, re: /instituteofinspectioncleaning(?:and)?restoration/i },
  { name: 'standard number named', re: new RegExp(`(?:(?<![\\p{L}\\p{N}])|ansi)S${LEAD}5${GAP}\\d${GAP}\\d(?!\\p{N})`, 'iu') },
  // Written as one word it needs no word boundary before it: a file name such as DryingS500.pdf counts.
  { name: 'standard number named', re: /S5\d\d(?!\p{N})/iu }
]

// The store holds plain text only. Reviews kept finding one more way to write a banned number that the
// patterns could not read (an HTML entity, a look-alike letter, a hidden character), so text is not decoded
// case by case: anything not on this list of characters, and anything written as code for a character, is
// refused. A character a real item needs is added here in a reviewed pull request.
const PLAIN = new RegExp('^[' +
  String.raw`\n\x20-\x7E` + // ASCII
  String.raw`\u00C0-\u0130\u0132-\u017F` + // accented Latin letters, for names; not the dotless i
  'αβγδεζηθκλμνξοπρστυφχψωΓΔΘΛΞΠΣΦΨΩ' + // Greek used in science; not iota, which reads as an i
  '°±·×÷§µ¼½¾¹²³⁰⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉−≤≥≈≠∞√∑∆∂‰' +
  '\u2013\u2014\u2018\u2019\u201C\u201D\u2026' + // dashes, curly quotes, ellipsis
  ']*$', 'u')
const CODED = [
  { name: 'an HTML entity', re: /&(?:#|nbsp|shy|[a-z][a-z0-9]*;)/i },
  { name: 'an HTML tag', re: /<[a-z!/?]/i },
  { name: 'a character escape', re: /\\[ux][0-9a-f{]/i },
  { name: 'percent encoding that does not decode to plain text', re: /%[0-9a-f]{2}/i } // what decodePercent left
]

// A URL may carry %20, so percent encoding is read once; what is still encoded after that is refused.
function decodePercent(s) {
  return s.replace(/(?:%[0-9a-f]{2})+/gi, m => { try { return decodeURIComponent(m) } catch { return m } })
}

// Why a string is not plain text, or null when it is.
function notPlain(s) {
  const read = decodePercent(s)
  const odd = [...read].find(c => !PLAIN.test(c))
  if (odd) return `the character U+${odd.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`
  return CODED.find(c => c.re.test(read))?.name ?? null
}

// One spelling for every way of typing the same characters: superscript digits and accents folded, invisible
// characters removed.
function foldText(s) {
  return decodePercent(s).normalize('NFKD').replace(/\p{M}/gu, '').replace(/(?!\s)[\p{Cc}\p{Cf}]/gu, '')
}

function stringsIn(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach(v => stringsIn(v, out))
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { out.push(k); stringsIn(v, out) }
  return out
}

// A file's text is its path plus its content: every string of a parsed JSON file, the raw text of any
// other. Raw JSON needs no scan of its own because rule:json-canonical refuses escapes and repeated keys.
const formsOf = (rel, text, parsed) => [rel, ...(parsed === undefined ? [text] : stringsIn(parsed))]

function bannedIn(forms) {
  const found = new Map()
  for (const form of forms) {
    // Raised and lowered digits are read both ways: as digits, and as footnote marks after the number.
    for (const reading of [form, form.replace(/[\u00B9\u00B2\u00B3\u2070-\u209C]+/g, ' ')]) {
      const folded = foldText(reading)
      for (const b of BANNED_TEXT) {
        const m = (b.lettersOnly ? folded.replace(/\P{L}/gu, '') : folded).match(b.re)
        if (m && !found.has(b.name)) found.set(b.name, m[0])
      }
    }
  }
  return [...found].map(([name, hit]) => ({ name, hit }))
}

// Where each kind of source may be published. A list of what is allowed, so a chat link, a blog or a search
// page is refused without having to be named. To add a host, add it here in a reviewed pull request.
const GOV_HOSTS = ['gov.au', 'govt.nz', 'gov', 'gov.uk', 'gc.ca', 'canada.ca', 'europa.eu', 'who.int', 'csiro.au', 'branz.co.nz']
const SOURCE_HOSTS = new Map([
  ['gov-report', GOV_HOSTS],
  ['dataset', [...GOV_HOSTS, 'zenodo.org', 'figshare.com', 'datadryad.org', 'osf.io', 'pangaea.de', 'data.mendeley.com', 'dataverse.harvard.edu', 'researchdata.edu.au']],
  ['patent', ['patents.google.com', 'worldwide.espacenet.com', 'patentscope.wipo.int', 'ipaustralia.gov.au', 'iponz.govt.nz', 'uspto.gov']]
])

// True when the url is a page on a host allowed for this kind of source. A front door or a search page names
// no document. A patent may sit on a search path, because rule:patent-url requires its number in the url.
// example.org is for the fictional fixtures only.
function urlAllowed(type, url, fixture) {
  let u
  try { u = new URL(url) } catch { return false }
  const hosts = [...SOURCE_HOSTS.get(type), ...(fixture ? ['example.org'] : [])]
  const page = u.pathname.length > 1 && (type === 'patent' || !/\/(?:search|find|results?)(?:[./]|$)/i.test(u.pathname))
  return u.protocol === 'https:' && !u.username && !u.password && page &&
    hosts.some(h => u.hostname === h || u.hostname.endsWith(`.${h}`))
}

// A source id that names nothing, or names a model.
const EMPTY_ID = /^(?:|.{1,2}|n a|none|null|unknown|not known|not available|tba|tbc|tbd|pending|placeholder)$/
const MODEL_ID = /gpt|openai|claude|gemini|grok|copilot|deepseek|perplexity|mistral|qwen|\bllama|\bllm|language model|\bmemory\b|\bai (?:generated|answer|output)\b/

const ID_FORMATS = {
  // Written as printed: no percent codes, and no "." or ".." segment that a browser would fold away.
  doi: /^10\.\d{4,9}\/(?!(?:.*\/)?\.{1,2}(?:\/|$))[^\s#?%]*[A-Za-z0-9][^\s#?%]*$/,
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

function validateAgainstSchema(schema, value, path = '') {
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
    const length = [...value].length
    const filled = [...value.trim()].length
    if (schema.minLength != null && filled < schema.minLength) errs.push(`${at}: ${filled} characters, minimum ${schema.minLength}`) // rule:schema-min-length
    if (schema.maxLength != null && length > schema.maxLength) errs.push(`${at}: ${length} characters, limit ${schema.maxLength}${path === 'statement' ? ' (a statement is a paraphrase; a long one is likely copied text)' : ''}`) // rule:max-length
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errs.push(`${at}: "${value}" does not match ${schema.pattern}`) // rule:schema-pattern
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) errs.push(`${at}: ${value} is below ${schema.minimum}`) // rule:schema-minimum
    if (schema.maximum != null && value > schema.maximum) errs.push(`${at}: ${value} is above ${schema.maximum}`) // rule:schema-maximum
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) errs.push(`${at}: ${value.length} entries, minimum ${schema.minItems}`) // rule:schema-min-items
    if (schema.maxItems != null && value.length > schema.maxItems) errs.push(`${at}: ${value.length} entries, maximum ${schema.maxItems}`) // rule:schema-max-items
    if (schema.items) value.forEach((v, i) => errs.push(...validateAgainstSchema(schema.items, v, `${at}[${i}]`))) // rule:schema-items
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) errs.push(`${path ? path + '.' : ''}${key}: required field missing`) // rule:schema-required
    }
    const props = schema.properties || {}
    for (const [key, v] of Object.entries(value)) {
      const sub = path ? `${path}.${key}` : key
      if (Object.hasOwn(props, key)) errs.push(...validateAgainstSchema(props[key], v, sub))
      else if (schema.additionalProperties === false) errs.push(`${sub}: field not allowed by the schema`) // rule:schema-additional
    }
  }
  return errs
}

// ---------- the store ----------

function normaliseStatement(s) {
  return String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (lstatSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

function isRealDate(s) {
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

// Checks one parsed item. `where` says which folder it sits in; returns a list of error strings.
function checkItem(item, schema, where) {
  const errs = []
  if (typeOf(item) !== 'object') return ['not a JSON object']
  const src = item.source

  // Source type first, so a model-sourced item is named as such rather than as a schema miss.
  if (typeOf(src) !== 'object' || typeof src.type !== 'string' || !src.type.trim()) {
    errs.push('source.type is missing: every item needs a primary source') // rule:source-type-missing
  } else if (MODEL_SOURCE_TYPES.has(src.type.trim().toLowerCase())) {
    errs.push(`source.type "${src.type}" is an AI model or memory; that is a lead, not evidence`) // rule:source-type-model
  }

  errs.push(...validateAgainstSchema(schema, item)) // rule:schema

  if (typeOf(src) === 'object' && typeof src.type === 'string' && typeof src.id === 'string') {
    const words = normaliseStatement(decodePercent(src.id))
    if (EMPTY_ID.test(words)) errs.push(`source.id "${src.id}" does not identify a source`) // rule:id-empty
    if (MODEL_ID.test(words)) errs.push(`source.id "${src.id}" names an AI model or memory; that is a lead, not evidence`) // rule:id-model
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
    if (src.type === 'pmid' && hasUrl && typeof src.id === 'string' && src.url.replace(/\/$/, '') !== `https://pubmed.ncbi.nlm.nih.gov/${src.id}`) errs.push(`source.url must be https://pubmed.ncbi.nlm.nih.gov/${src.id}/`) // rule:pmid-url
    if (hasUrl && SOURCE_HOSTS.has(src.type) && !urlAllowed(src.type, src.url, where.fixture)) errs.push(`source.url "${src.url}" is not a page on a host allowed for a ${src.type} source (SOURCE_HOSTS in scripts/check-ip-evidence.mjs)`) // rule:url-host
    if (src.type === 'patent' && hasUrl && typeof src.id === 'string' && !src.url.includes(src.id.replace(/\D*\d?$/, '').replace(/^\D+/, ''))) errs.push(`source.url does not carry the patent number ${src.id}`) // rule:patent-url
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
    const last = Array.isArray(item.verified_by) ? item.verified_by.map(v => (v && typeof v.at === 'string' ? v.at : '')).sort().at(-1) : ''
    if (last && item.verified_at < last) errs.push(`verified_at "${item.verified_at}" is before the last check on ${last}`) // rule:date-order
  }

  if (typeof item.id === 'string') {
    if (where.file !== `${item.id}.json`) errs.push(`file is named ${where.file} but id is "${item.id}"`) // rule:file-name
    if (where.fixture && !item.id.startsWith('fx-')) errs.push(`fixture id "${item.id}" must start with "fx-"`) // rule:fixture-prefix
    if (!where.fixture && item.id.startsWith('fx-')) errs.push(`id "${item.id}" starts with "fx-" but sits outside _fixtures/`) // rule:fixture-prefix-real
  }
  if (typeof item.topic === 'string' && item.topic !== where.topic) errs.push(`topic "${item.topic}" does not match its folder "${where.topic}"`) // rule:topic-folder
  return errs
}

function checkStore(root, schemaPath = SCHEMA_PATH) {
  if (!existsSync(root) || !statSync(root).isDirectory()) return { setupError: `root ${root} does not exist` }
  if (!existsSync(schemaPath)) return { setupError: `schema ${schemaPath} does not exist` }
  let schema
  try { schema = JSON.parse(readFileSync(schemaPath, 'utf8')) } catch (e) { return { setupError: `schema ${schemaPath} cannot be read (${e.message})` } }
  const errors = []
  const items = []
  const seen = new Map()

  for (const abs of walk(root)) {
    const rel = relative(root, abs).split(/[\\/]/).join('/')
    if (!lstatSync(abs).isFile()) {
      errors.push(`${rel}: not a regular file; links are not followed`) // rule:regular-file
      continue
    }
    const text = readFileSync(abs, 'utf8')
    let item, parseError
    if (rel.endsWith('.json')) { try { item = JSON.parse(text) } catch (e) { parseError = e } }
    const forms = formsOf(rel, text, item)
    const odd = forms.map(notPlain).find(Boolean)
    if (odd) errors.push(`${rel}: holds ${odd}; the store is plain text only, written as a reader sees it`) // rule:plain-text
    for (const b of bannedIn(forms)) errors.push(`${rel}: ${b.name} ("${b.hit}"); standard text and its numbers stay out of the evidence store`) // rule:banned-text
    // One way to write a file: no escapes, no repeated keys (the parser keeps only the last one).
    const canonical = item === undefined ? text : JSON.stringify(item, null, 2)
    if (text !== canonical && text !== `${canonical}\n`) errors.push(`${rel}: not in the one accepted JSON form (JSON.stringify with 2 spaces: no escapes, no repeated keys)`) // rule:json-canonical
    if (rel === 'schema.json' || rel === 'README.md') continue

    const parts = rel.split('/')
    const fixture = parts[0] === '_fixtures'
    const tail = fixture ? parts.slice(1) : parts
    if (tail.length !== 2 || !rel.endsWith('.json')) {
      errors.push(`${rel}: unexpected file; items go in <topic>/<id>.json or _fixtures/<topic>/<id>.json`) // rule:unexpected-file
      continue
    }
    const where = { topic: tail[0], file: tail[1], fixture }
    if (parseError) {
      errors.push(`${rel}: not valid JSON (${parseError.message})`) // rule:json-valid
      continue
    }
    const errs = checkItem(item, schema, where)
    for (const e of errs) errors.push(`${rel}: ${e}`)

    if (item && typeof item === 'object' && typeOf(item.source) === 'object' && typeof item.source.type === 'string' && typeof item.source.id === 'string' && typeof item.statement === 'string') {
      const key = `${item.source.type}|${item.source.id.trim().toLowerCase()}|${normaliseStatement(item.statement)}`
      if (seen.has(key)) errors.push(`${rel}: duplicate of ${seen.get(key)} (same source id and statement)`) // rule:duplicate
      else seen.set(key, rel)
    }
    items.push({ rel, topic: where.topic, fixture, gem: item && item.in_model_baseline === false, jurisdiction: item && item.jurisdiction })
  }
  return { errors, items }
}

function summarise(items) {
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
  // Anything but the one known form stops here: `--root=<dir>` used to be ignored, so the default store was
  // checked and reported instead of the one asked for.
  if (argv.length && !(argv.length === 2 && argv[0] === '--root' && argv[1])) {
    console.error('usage: check-ip-evidence.mjs [--root <dir>]')
    return 2
  }
  const root = argv.length ? argv[1] : DEFAULT_ROOT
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

process.exit(main(process.argv.slice(2)))
