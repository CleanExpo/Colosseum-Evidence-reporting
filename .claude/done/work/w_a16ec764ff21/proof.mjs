// Real-Docker proof for UNI-4232: run the real integration script once and check that the one volume its own
// container created is gone afterwards. Usage: node proof.mjs fail|pass
//   fail: the migration step is made to fail, so the run stops part way with the database already up.
//   pass: one real test area against the built app (needs npm ci; the script builds the app itself).
// Other jobs share this Docker, so the check follows the container's own volume by name and never compares lists.
// It removes nothing: a leftover volume is named so that its owner can look at it.
import { spawnSync, execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mode = process.argv[2]
if (!['fail', 'pass'].includes(mode)) { console.error('usage: proof.mjs fail|pass'); process.exit(2) }
const real = execFileSync('/usr/bin/which', ['docker'], { encoding: 'utf8' }).trim()
const dir = mkdtempSync(join(tmpdir(), 'uni4232-'))
const count = () => execFileSync(real, ['volume', 'ls', '-q'], { encoding: 'utf8' }).split('\n').filter(Boolean).length
const put = (name, body) => { writeFileSync(join(dir, name), `#!/bin/sh\n${body}`); chmodSync(join(dir, name), 0o755) }
// A pass-through docker that also notes the container's name and volume right after `docker run`.
put('docker', `"${real}" "$@"; code=$?
if [ "$1" = run ] && [ $code -eq 0 ]; then
  while [ $# -gt 0 ]; do [ "$1" = --name ] && name="$2"; shift; done
  "${real}" inspect -f '{{.Name}} {{range .Mounts}}{{.Type}}:{{.Name}} {{end}}' "$name" > "${dir}/seen"
fi
exit $code
`)
if (mode === 'fail') put('npx', 'echo "planted migration failure" >&2; exit 1\n')
try {
  const before = count()
  const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, CI_POSTGRES: '', TEST_ONLY: mode === 'pass' ? 'ids' : '' }
  const r = spawnSync(process.execPath, ['scripts/unite/test-integration.mjs'], { env, stdio: 'inherit' })
  const after = count()
  const seen = readFileSync(join(dir, 'seen'), 'utf8').trim()
  const [name, ...mounts] = seen.split(/\s+/)
  const volumes = mounts.filter(m => m.startsWith('volume:')).map(m => m.slice(7))
  const left = volumes.filter(v => spawnSync(real, ['volume', 'inspect', v]).status === 0)
  const running = spawnSync(real, ['container', 'inspect', name.replace(/^\//, '')]).status === 0
  console.log(`PROOF ${mode}: script exit ${r.status}; container ${name} present=${running}; its volumes ${volumes.join(',') || 'none'}; left ${left.join(',') || 'none'}; all volumes on this Docker before ${before}, after ${after}`)
  const exitOk = mode === 'pass' ? r.status === 0 : r.status === 1
  process.exitCode = exitOk && volumes.length === 1 && left.length === 0 && !running ? 0 : 1
} finally { rmSync(dir, { recursive: true, force: true }) }
