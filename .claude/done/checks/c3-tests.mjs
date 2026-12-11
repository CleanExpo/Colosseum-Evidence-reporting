// C3: run the integration suite (real app + disposable Postgres) and check its coverage honestly.
// Passes only when: the harness exits 0, every one of the six areas has at least 2 passing tests,
// nothing is skipped, and every TODO (known defect) names a promise-map id (PM-<n>) that exists in .unite/PROMISES.md.
import { spawnSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
const run = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', '-s', 'test:integration'], { stdio: 'inherit', shell: process.platform === 'win32' })
if (run.status !== 0) { console.error(`test:integration exit ${run.status}`); process.exit(1) }
const file = '.unite/test-results.json'
if (!existsSync(file)) { console.error(`${file} not written`); process.exit(1) }
const r = JSON.parse(readFileSync(file, 'utf8'))
const areas = ['auth', 'tenant-isolation', 'uploads', 'billing-webhook', 'refunds', 'exports']
const promises = readFileSync('.unite/PROMISES.md', 'utf8')
let bad = 0
for (const a of areas) {
  const s = r.areas?.[a]
  if (!s) { console.error(`area ${a}: no results`); bad++; continue }
  if (s.pass < 2) { console.error(`area ${a}: only ${s.pass} passing tests`); bad++ }
  if (s.skip > 0) { console.error(`area ${a}: ${s.skip} skipped`); bad++ }
  if (s.fail > 0) { console.error(`area ${a}: ${s.fail} failed`); bad++ }
  for (const t of s.todos ?? []) {
    const id = /PM-\d+/.exec(t)?.[0]
    if (!id || !new RegExp(`\\b${id}\\b`).test(promises)) { console.error(`area ${a}: todo without a promise-map id: ${t}`); bad++ }
  }
}
if (r.headSha && r.headSha !== spawnSync('git', ['rev-parse', 'HEAD']).stdout.toString().trim()) { console.error('results are for another HEAD'); bad++ }
if (bad) process.exit(1)
console.log('C3 ok', JSON.stringify(Object.fromEntries(areas.map(a => [a, { pass: r.areas[a].pass, todo: (r.areas[a].todos ?? []).length }]))))
