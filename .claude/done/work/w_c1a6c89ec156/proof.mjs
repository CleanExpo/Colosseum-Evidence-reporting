// UNI-4120, paper DOI 10.1002/gch2.70127: checks what the two repository checks do not look at.
// Usage: node proof.mjs scope|items [base]
//   scope: against the merge base, this branch only ADDS files, and only evidence, receipts and its contract.
//   items: each added item is from this paper, was checked by Claude and GPT, names where the work was done in
//          jurisdiction_note, and makes no claim about building filtration, remediation or occupancy.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const [mode, base = 'origin/main'] = process.argv.slice(2)
const DOI = '10.1002/gch2.70127'
const rows = execFileSync('git', ['diff', '--no-renames', '--name-status', `${base}...HEAD`], { encoding: 'utf8' }).split('\n').filter(Boolean).map(l => l.split('\t'))
const items = rows.filter(([s, f]) => s === 'A' && /^ip-evidence\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(f)).map(([, f]) => f)
const bad = []
if (mode === 'scope') {
  const ok = /^(?:ip-evidence\/[a-z0-9-]+\/[a-z0-9-]+\.json|ip-evidence-receipts\/[a-z0-9-]+\/[a-z0-9-]+\.json|\.claude\/done\/work\/w_c1a6c89ec156\/(?:contract\.json|criteria-in\.json|lock\.json|proof\.mjs))$/
  for (const [s, f] of rows) if (s !== 'A' || !ok.test(f)) bad.push(`${s} ${f}: not an added evidence, receipt or contract file`)
  if (!items.length) bad.push('no evidence item is added')
} else if (mode === 'items') {
  if (!items.length) bad.push('no evidence item is added')
  const sources = new Set()
  for (const f of items) {
    const i = JSON.parse(readFileSync(f, 'utf8'))
    const r = JSON.parse(readFileSync(f.replace(/^ip-evidence\//, 'ip-evidence-receipts/'), 'utf8'))
    sources.add(r.source_file?.sha256)
    if (i.source.type !== 'doi' || i.source.id !== DOI) bad.push(`${f}: source is ${i.source.id}`)
    const fam = i.verified_by.map(v => v.family)
    for (const need of ['claude', 'gpt']) if (!fam.includes(need)) bad.push(`${f}: not checked by ${need}`)
    if (!['AU', 'international'].includes(i.jurisdiction)) bad.push(`${f}: jurisdiction ${i.jurisdiction}`)
    if (!i.jurisdiction_note) bad.push(`${f}: no location recorded in jurisdiction_note`)
    if (i.jurisdiction === 'AU' && !/Australia/.test(i.jurisdiction_note || '')) bad.push(`${f}: tagged AU without an Australian location`)
    const m = i.statement.match(/\bproven\b|\bproves?\b|remediat|occupan|occupy|safe\b|building filtration/i)
    if (m) bad.push(`${f}: statement says "${m[0]}"`)
  }
  if (sources.size > 1) bad.push('the receipts name more than one source file')
} else { console.error('usage: proof.mjs scope|items [base]'); process.exit(2) }
for (const b of bad) console.error(`- ${b}`)
console.log(`${mode}: ${rows.length} changed file(s), ${items.length} new item(s), ${bad.length} problem(s)`)
process.exit(bad.length ? 1 : 0)
