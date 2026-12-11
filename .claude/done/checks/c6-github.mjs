// C6: GitHub Actions ran the CI workflow on this exact HEAD and every job concluded success.
import { execFileSync } from 'node:child_process'
const GH = process.platform === 'win32' ? 'C:\\Program Files\\GitHub CLI\\gh.exe' : 'gh'
const head = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim()
const runs = JSON.parse(execFileSync(GH, ['run', 'list', '--repo', 'CleanExpo/Colosseum-Evidence-reporting', '--commit', head, '--workflow', 'ci.yml', '--json', 'databaseId,status,conclusion', '--limit', '5']).toString())
if (!runs.length) { console.error(`no CI run for ${head}`); process.exit(1) }
const run = runs[0]
if (run.status !== 'completed' || run.conclusion !== 'success') { console.error(`CI run ${run.databaseId}: ${run.status}/${run.conclusion}`); process.exit(1) }
const jobs = JSON.parse(execFileSync(GH, ['api', `repos/CleanExpo/Colosseum-Evidence-reporting/actions/runs/${run.databaseId}/jobs`]).toString()).jobs
const need = ['typecheck', 'build', 'integration', 'smoke']
let bad = 0
for (const n of need) {
  const j = jobs.find(x => x.name.toLowerCase().includes(n))
  if (!j) { console.error(`job ${n} missing`); bad++; continue }
  if (j.conclusion !== 'success') { console.error(`job ${j.name}: ${j.conclusion}`); bad++ }
  const skipped = (j.steps ?? []).filter(s => s.conclusion === 'skipped')
  if (skipped.length) { console.error(`job ${j.name}: skipped steps ${skipped.map(s => s.name).join(', ')}`); bad++ }
}
if (bad) process.exit(1)
console.log('C6 ok', run.databaseId, jobs.map(j => `${j.name}=${j.conclusion}`).join(' '))
