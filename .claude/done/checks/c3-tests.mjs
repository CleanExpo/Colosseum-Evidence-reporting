// C3: run the integration suite (real app + disposable Postgres), then apply the one shared results rule
// (scripts/unite/check-test-results.mjs). This file holds no rule of its own.
import { spawnSync } from 'node:child_process'
const win = process.platform === 'win32'
const run = spawnSync(win ? 'npm.cmd' : 'npm', ['run', '-s', 'test:integration'], { stdio: 'inherit', shell: win })
if (run.status !== 0) { console.error(`test:integration exit ${run.status}`); process.exit(1) }
const check = spawnSync(process.execPath, ['scripts/unite/check-test-results.mjs'], { stdio: 'inherit' })
process.exit(check.status ?? 1)
