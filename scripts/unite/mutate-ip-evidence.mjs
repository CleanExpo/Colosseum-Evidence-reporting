// Mutation check for the primary-source gate (UNI-4120): proves every rule has a test that can fail.
//
// For each line in scripts/check-ip-evidence.mjs tagged `// rule:<name>`, this copies the script into a
// temporary folder, switches that one rule off (its error is no longer recorded), and runs
// tests/unit/ip-evidence-check.test.mjs against the copy. A rule whose tests still pass SURVIVED and
// fails this run. The real files are never edited. A control run on the unmutated copy goes first:
// it must pass, or no result below means anything.
import { execFile } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SCRIPT_SRC = readFileSync(join(ROOT, 'scripts', 'check-ip-evidence.mjs'), 'utf8')
const SCHEMA_SRC = readFileSync(join(ROOT, 'ip-evidence', 'schema.json'), 'utf8')
const TESTS = join(ROOT, 'tests', 'unit', 'ip-evidence-check.test.mjs')

async function runTests(scriptSrc, schemaSrc) {
  const dir = mkdtempSync(join(tmpdir(), 'ip-evidence-mutant-'))
  try {
    mkdirSync(join(dir, 'scripts'))
    mkdirSync(join(dir, 'ip-evidence'))
    writeFileSync(join(dir, 'scripts', 'check-ip-evidence.mjs'), scriptSrc)
    writeFileSync(join(dir, 'ip-evidence', 'schema.json'), schemaSrc)
    // status is null when the run was killed (timeout), which counts as neither a pass nor a kill.
    const r = await new Promise(resolve => {
      const child = execFile(process.execPath, ['--test', '--test-reporter=tap', TESTS], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, IP_EVIDENCE_SCRIPT: join(dir, 'scripts', 'check-ip-evidence.mjs') },
        timeout: 120_000
      }, (_err, stdout) => resolve({ status: child.exitCode, stdout }))
    })
    // The counts are read from TAP output, requested explicitly: Node 24 defaults to the spec reporter
    // even when stdout is not a terminal, and a count that cannot be read must fail the control.
    const fail = Number((r.stdout.match(/^# fail (\d+)/m) || [])[1] ?? NaN)
    const pass = Number((r.stdout.match(/^# pass (\d+)/m) || [])[1] ?? NaN)
    return { code: r.status, pass, fail }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const control = await runTests(SCRIPT_SRC, SCHEMA_SRC)
console.log(`control (no mutation): exit ${control.code}, ${control.pass} pass, ${control.fail} fail`)
if (control.code !== 0 || !(control.pass > 0)) { console.error('control run failed; mutation results would mean nothing'); process.exit(1) }

const mutants = []
const lines = SCRIPT_SRC.split('\n')
lines.forEach((line, i) => {
  const m = line.match(/\/\/ rule:([a-z-]+)\s*$/)
  if (!m) return
  const mutated = line.replace(/\b(errs|errors)\.push\(/g, '$1.concat(')
  if (mutated === line) { mutants.push({ name: m[1], error: 'tagged line has no push() to switch off' }); return }
  const copy = [...lines]
  copy[i] = mutated
  mutants.push({ name: m[1], script: copy.join('\n'), schema: SCHEMA_SRC })
})

// The 400-character limit lives in schema.json; remove it there too.
const schema = JSON.parse(SCHEMA_SRC)
delete schema.properties.statement.maxLength
mutants.push({ name: 'schema.json statement maxLength removed', script: SCRIPT_SRC, schema: JSON.stringify(schema, null, 2) })

if (mutants.length < 2) { console.error('found no tagged rules; nothing was tested'); process.exit(1) }

// Four at a time: each mutant has its own temporary folder, so they cannot affect each other.
const results = new Array(mutants.length)
let next = 0
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < mutants.length) {
    const i = next++
    if (!mutants[i].error) results[i] = await runTests(mutants[i].script, mutants[i].schema)
  }
}))

let survived = 0
console.log('\n| Rule switched off | Result |\n|---|---|')
for (const [i, mu] of mutants.entries()) {
  if (mu.error) { survived++; console.log(`| ${mu.name} | ERROR: ${mu.error} |`); continue }
  const r = results[i]
  const killed = r.code !== 0 && r.fail > 0
  if (!killed) survived++
  console.log(`| ${mu.name} | ${killed ? 'KILLED' : 'SURVIVED'} (${r.pass} pass, ${r.fail} fail) |`)
}
console.log(`\n${mutants.length} mutation(s), ${mutants.length - survived} killed, ${survived} survived`)
process.exit(survived ? 1 : 0)
