// C1: safety-net documents exist and CLAUDE.md points every session at .unite/.
import { existsSync, readFileSync } from 'node:fs'
const need = ['CLAUDE.md', 'REVIEW.md', '.unite/PLAN.md', '.unite/NEXT.md', '.unite/PROMISES.md', '.unite/RECEIPTS.md', '.unite/IMPOSSIBLE.md', '.unite/DONE.md', '.unite/LEARNING-LOG.md']
const missing = need.filter(f => !existsSync(f))
if (missing.length) { console.error('missing:', missing.join(', ')); process.exit(1) }
const claude = readFileSync('CLAUDE.md', 'utf8')
for (const f of ['.unite/NEXT.md', '.unite/PROMISES.md', '.unite/DONE.md', '.unite/IMPOSSIBLE.md', '.unite/LEARNING-LOG.md']) {
  if (!claude.includes(f)) { console.error(`CLAUDE.md does not name ${f}`); process.exit(1) }
}
for (const rule of ['neutral evidence report', 'never commit to main']) {
  if (!claude.toLowerCase().includes(rule)) { console.error(`CLAUDE.md lacks rule: ${rule}`); process.exit(1) }
}
console.log('C1 ok')
