// C5: this unit adds a safety net only. No product code under app/, components/, lib/, prisma/ or proxy.ts changes.
// Negative control: run with SCOPE_SELFTEST=1 to prove the check rejects a product path.
import { execFileSync } from 'node:child_process'
const FORBIDDEN = [/^app\//, /^components\//, /^lib\//, /^prisma\//, /^proxy\.ts$/, /^next\.config\./, /^instrumentation\.ts$/]
function violations(paths) { return paths.filter(p => FORBIDDEN.some(r => r.test(p))) }
// Control first, every run: a planted product path must be caught and a test path must not.
{
  const v = violations(['tests/x.test.mjs', 'lib/server/billing.ts'])
  if (v.length !== 1 || v[0] !== 'lib/server/billing.ts') { console.error('control: planted product path not caught'); process.exit(1) }
}
const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main']).toString().trim()
const changed = execFileSync('git', ['diff', '--name-only', base, 'HEAD']).toString().split('\n').filter(Boolean)
const dirty = execFileSync('git', ['status', '--porcelain']).toString().split('\n').filter(Boolean).map(l => l.slice(3))
const v = violations([...changed, ...dirty])
if (v.length) { console.error('product code changed in a safety-net unit:', v.join(', ')); process.exit(1) }
console.log('C5 ok', changed.length, 'files changed, none in product code')
