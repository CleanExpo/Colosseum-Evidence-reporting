// The one rule for what a passing integration run means. Called by CI and by .claude/done/checks/c3-tests.mjs;
// never copy this logic elsewhere. Passes only when each of the six areas has at least 2 passing tests,
// none skipped or failed, every known-defect TODO names a PM-<n> id that exists in .unite/PROMISES.md,
// and the results were written for the current HEAD.
import { readFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const file = process.argv[2] || '.unite/test-results.json'
if (!existsSync(file)) { console.error(`${file} not written`); process.exit(1) }
const r = JSON.parse(readFileSync(file, 'utf8'))
const areas = ['auth', 'tenant-isolation', 'uploads', 'billing-webhook', 'refunds', 'exports']
const promises = readFileSync('.unite/PROMISES.md', 'utf8')
const ids = new Set([...promises.matchAll(/^\|\s*(PM-\d+)\s*\|/gm)].map(m => m[1]))
let bad = 0
for (const a of areas) {
  const s = r.areas?.[a]
  if (!s) { console.error(`area ${a}: no results`); bad++; continue }
  if (s.pass < 2) { console.error(`area ${a}: only ${s.pass} passing tests`); bad++ }
  if (s.skip > 0) { console.error(`area ${a}: ${s.skip} skipped`); bad++ }
  if (s.fail > 0) { console.error(`area ${a}: ${s.fail} failed`); bad++ }
  for (const t of s.todos ?? []) {
    const id = /PM-\d+/.exec(t)?.[0]
    if (!id || !ids.has(id)) { console.error(`area ${a}: todo not tied to a promise-map row: ${t}`); bad++ }
  }
}
const head = spawnSync('git', ['rev-parse', 'HEAD']).stdout?.toString().trim()
if (!r.headSha || r.headSha !== head) { console.error(`results are for ${r.headSha}, not HEAD ${head}`); bad++ }
if (bad) process.exit(1)
console.log('test results ok', JSON.stringify(Object.fromEntries(areas.map(a => [a, { pass: r.areas[a].pass, todo: (r.areas[a].todos ?? []).length }]))))
