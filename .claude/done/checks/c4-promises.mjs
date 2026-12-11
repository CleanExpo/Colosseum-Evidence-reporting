// C4: the promise map is complete and every row is labelled with evidence.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
const text = readFileSync('.unite/PROMISES.md', 'utf8')
const rows = text.split('\n').filter(l => /^\|\s*PM-\d+\s*\|/.test(l))
const LABELS = ['WORKS', 'BROKEN', 'FAKE', 'MISSING', 'WRONG-CLAIM']
let bad = 0
const ids = new Set()
for (const row of rows) {
  const cells = row.split('|').slice(1, -1).map(c => c.trim())
  const [id, , , label, evidence] = cells
  if (ids.has(id)) { console.error(`duplicate ${id}`); bad++ }
  ids.add(id)
  if (!LABELS.includes(label)) { console.error(`${id}: label "${label}" is not one of ${LABELS.join('/')}`); bad++ }
  if (!evidence || evidence.length < 12) { console.error(`${id}: no evidence anchor`); bad++ }
}
if (rows.length < 30) { console.error(`only ${rows.length} promises mapped (need >= 30)`); bad++ }
// every API route must appear in the map
function walk(d) { return readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p] }) }
const routes = walk('app/api').filter(p => p.endsWith('route.ts')).map(p => '/' + p.replace(/\\/g, '/').replace(/^app\//, '').replace(/\/route\.ts$/, ''))
for (const r of routes) if (!text.includes(r)) { console.error(`route ${r} not in promise map`); bad++ }
if (bad) process.exit(1)
const counts = Object.fromEntries(LABELS.map(l => [l, rows.filter(r => r.split('|')[4]?.trim() === l).length]))
console.log('C4 ok', rows.length, 'promises', JSON.stringify(counts))
