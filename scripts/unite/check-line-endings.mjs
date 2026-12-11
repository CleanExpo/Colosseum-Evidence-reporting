// The one rule for line endings (UNI-3896): a tracked text file must be stored in git with LF only.
// Files marked -text in .gitattributes (binary files and the done-harness files) are exempt.
// Called by CI and by tests/harness/line-endings.test.mjs; never copy this logic elsewhere.
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

// eolOutput is the text printed by `git ls-files --eol`. Returns the paths that break the rule.
export function findBadLineEndings(eolOutput) {
  const bad = []
  for (const line of eolOutput.split('\n')) {
    if (!line.trim()) continue
    const tab = line.indexOf('\t')
    if (tab < 0) throw new Error(`unexpected git ls-files --eol line: ${line}`)
    const [index, , attr] = line.slice(0, tab).trim().split(/\s+/)
    const path = line.slice(tab + 1)
    if (attr === 'attr/-text') continue
    if (index === 'i/crlf' || index === 'i/mixed') bad.push(`${index} ${path}`)
  }
  return bad
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = spawnSync('git', ['ls-files', '--eol'], { encoding: 'utf8' })
  if (r.status !== 0 || !r.stdout.trim()) {
    console.error(`git ls-files --eol failed or listed nothing (exit ${r.status}): ${r.stderr}`)
    process.exit(1)
  }
  const bad = findBadLineEndings(r.stdout)
  if (bad.length) {
    console.error(`${bad.length} tracked text file(s) stored with CRLF. Fix: renormalise them (git add --renormalize .) and commit.`)
    for (const b of bad) console.error(`  ${b}`)
    process.exit(1)
  }
  console.log(`line endings OK: ${r.stdout.trim().split('\n').length} tracked files checked`)
}
