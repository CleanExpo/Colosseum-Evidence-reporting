// Real-Docker proof for UNI-4232: run the real integration script once and check that the one container it created,
// and that container's one volume, are gone afterwards. Usage: node proof.mjs fail|pass
//   fail: the migration step is made to fail, so the run stops part way with the database already up.
//   pass: one real test area against the built app (needs npm ci; the script builds the app itself).
// Other jobs share this Docker, so the check follows the container's own id and volume name. It removes nothing.
import { spawnSync, execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mode = process.argv[2]
if (!['fail', 'pass'].includes(mode) || process.argv.length !== 3) { console.error('usage: proof.mjs fail|pass'); process.exit(2) }
const real = execFileSync('/usr/bin/which', ['docker'], { encoding: 'utf8' }).trim()
const dir = mkdtempSync(join(tmpdir(), 'uni4232-'))
// Complete lists: execFileSync throws when docker cannot answer, so an unanswered question never reads as "gone".
const list = (...args) => execFileSync(real, args, { encoding: 'utf8' }).split('\n').filter(Boolean)
const read = name => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8').trim() : '')
const put = (name, body) => { writeFileSync(join(dir, name), `#!/bin/sh\n${body}`); chmodSync(join(dir, name), 0o755) }
// A pass-through docker that also notes the container's id and volume right after `docker run`.
put('docker', `"${real}" "$@"; code=$?
if [ "$1" = run ] && [ $code -eq 0 ]; then
  while [ $# -gt 0 ]; do [ "$1" = --name ] && name="$2"; shift; done
  "${real}" inspect -f '{{.Id}} {{range .Mounts}}{{.Type}}:{{.Name}} {{end}}' "$name" > "${dir}/seen"
fi
exit $code
`)
if (mode === 'fail') put('npx', `echo "$*" > "${dir}/npx-called"; echo "planted migration failure" >&2; exit 1\n`)
try {
  const before = list('volume', 'ls', '-q').length
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, CI_POSTGRES: '', TEST_ONLY: mode === 'pass' ? 'ids' : '' }
  const r = spawnSync(process.execPath, ['scripts/unite/test-integration.mjs'], { env, stdio: 'inherit' })
  const now = list('volume', 'ls', '-q')
  const [id, ...mounts] = read('seen').split(/\s+/)
  const volumes = mounts.filter(m => m.startsWith('volume:')).map(m => m.slice(7))
  const left = volumes.filter(v => now.includes(v))
  const present = list('ps', '-aq', '--no-trunc').includes(id)
  console.log(`PROOF ${mode}: script exit ${r.status}; container ${id.slice(0, 12)} present=${present}; its volumes ${volumes.join(',') || 'none'}; left ${left.join(',') || 'none'}; all volumes on this Docker before ${before}, after ${now.length}`)
  const endedAsPlanned = mode === 'pass' ? r.status === 0 : r.status === 1 && read('npx-called') === 'prisma migrate deploy'
  process.exitCode = endedAsPlanned && /^[0-9a-f]{64}$/.test(id) && volumes.length === 1 && left.length === 0 && !present ? 0 : 1
} finally { rmSync(dir, { recursive: true, force: true }) }
