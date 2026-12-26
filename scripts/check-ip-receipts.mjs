// Run receipts for the IP evidence store (UNI-4120). scripts/check-ip-evidence.mjs checks what an item
// declares in `verified_by`; this checks that each model named there has a saved run that read this exact
// item and supported it. One receipt per real item: ip-evidence-receipts/<topic>/<id>.json.
//
// It fails when a receipt is missing, when the item or its source was changed after it was checked, when a named model has
// no matching run, when a saved answer does not match its hash or does not support the item, or when an item
// that was dropped is back in the store.
//
// What it cannot prove: a receipt is a file in this repository, so a person could write a false one. The full
// prompts and raw outputs stay on the machine that ran them; their hashes are in the receipt.
//
// Usage: node scripts/check-ip-receipts.mjs [--root <repo dir>]
// Exit 0: every real item has valid receipts. Exit 1: at least one problem. Exit 2: nothing to check.
// This file is a command, not a module: it always runs when started.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
if (argv.length && !(argv.length === 2 && argv[0] === '--root' && argv[1])) {
  console.error('usage: check-ip-receipts.mjs [--root <repo dir>]')
  process.exit(2)
}
const ROOT = argv[1] || fileURLToPath(new URL('../', import.meta.url))
const sha = s => createHash('sha256').update(s).digest('hex')
const HEX = /^[0-9a-f]{64}$/

// The parts of an item the models were shown. Any change to them needs a new check.
const checkedText = item => JSON.stringify({ id: item.id, kind: item.kind, statement: item.statement, quantitative: item.quantitative ?? null })

// { '<topic>/<id>': parsed file } for every .json one folder down.
function load(dir) {
  const out = new Map()
  if (!existsSync(dir)) return out
  for (const topic of readdirSync(dir, { withFileTypes: true })) {
    if (!topic.isDirectory() || topic.name === '_fixtures') continue
    for (const f of readdirSync(join(dir, topic.name))) {
      if (f.endsWith('.json')) out.set(`${topic.name}/${f.slice(0, -5)}`, JSON.parse(readFileSync(join(dir, topic.name, f), 'utf8')))
    }
  }
  return out
}

function runProblems(run, item) {
  const p = []
  if (run.exit !== 0) p.push(`exit ${run.exit}`)
  for (const k of ['input_sha256', 'output_sha256', 'raw_output_sha256']) if (!HEX.test(run[k] || '')) p.push(`${k} is not a sha256`)
  if (sha(String(run.answer)) !== run.output_sha256) p.push('the saved answer does not match output_sha256')
  let verdict
  try { verdict = JSON.parse(run.answer).items.find(i => i.id === item.id) } catch { /* reported just below */ }
  if (!verdict || verdict.supported !== true || verdict.copied !== false) p.push('its answer does not support the item')
  return p
}

const items = load(join(ROOT, 'ip-evidence'))
const receipts = load(join(ROOT, 'ip-evidence-receipts'))
const errors = []
let runs = 0

for (const [key, item] of items) {
  const receipt = receipts.get(key)
  if (!receipt) { errors.push(`${key}: no receipt at ip-evidence-receipts/${key}.json`); continue }
  if (receipt.checked_sha256 !== sha(checkedText(item))) errors.push(`${key}: the item is not the text that was checked; check it again`)
  // The receipt names the document that was read, so another citation cannot borrow its runs.
  if (receipt.item !== item.id) errors.push(`${key}: the receipt is for item "${receipt.item}"`)
  if (!receipt.source || JSON.stringify(receipt.source) !== JSON.stringify(item.source)) errors.push(`${key}: the source is not the one that was checked; check it again`)
  if (!HEX.test(receipt.source_file?.sha256 || '')) errors.push(`${key}: the receipt has no sha256 of the document that was read`)
  for (const v of item.verified_by) {
    if (v.family === 'human') continue
    const run = (receipt.checks || []).find(r => r.family === v.family && r.model_reported_by_cli === v.model && String(r.started_at).slice(0, 10) === v.at)
    if (!run) { errors.push(`${key}: verified_by names ${v.family} ${v.model} on ${v.at}, but no run matches`); continue }
    runs++
    for (const p of runProblems(run, item)) errors.push(`${key}: ${v.family} ${v.model}: ${p}`)
  }
}
const ids = new Set([...items.values()].map(i => i.id))
for (const key of receipts.keys()) {
  const [topic, id] = key.split('/')
  if (topic === 'dropped') { if (ids.has(id)) errors.push(`${id}: was dropped, but is in the store`) }
  else if (!items.has(key)) errors.push(`${key}: receipt has no item`)
}

if (errors.length) {
  console.error(`check:ip-receipts FAILED: ${errors.length} problem(s)`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}
if (items.size === 0) { console.error('check:ip-receipts: no real items; nothing was checked'); process.exit(2) }
console.log(`check:ip-receipts ok: ${items.size} item(s), ${runs} model run(s) matched`)
