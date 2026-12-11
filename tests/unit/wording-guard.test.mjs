// Wording guard (UNI-3892). Colosseum reports are neutral evidence reports. This scans displayed
// copy in app/, components/ and lib/ and fails on phrases that overclaim. A match is allowed only
// when the same sentence negates it (not / never / no / n't), e.g. "It is not a final report".
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DIRS = ['app', 'components', 'lib']
const EXT = /\.(tsx?|md)$/

export const BANNED = [
  /professional evidence report/i,
  /final report/i,
  /issued\s*[·\-.·]\s*revision/i,
  /stand behind/i,
  /ready for (a |the )?(insurer|lawyer|adjusters?)/i,
  /clearance/i,
  /safe[\s-]to[\s-]reoccupy/i,
  /\bcertif(y|ies|ied|ication)\b/i,
  /professional (commentary|export|pdf|report)/i,
  /finished report/i,
  /issued to client/i,
  /holds up when|lawyer can follow/i,
  /\bproposed\b|credit pack|A\$\s?99\b|\$99\b|for 50 reports|No subscription|Pay once/i,
  /complian(t|ce)/i,
  /guarantee/i,
  /removes bias|eliminates bias|bias-free|taking away the bias/i,
]
const NEGATION = /\b(not|never|no|without)\b|n[’']t\b/i

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name === 'generated') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (EXT.test(name)) out.push(p)
  }
  return out
}

// Sentence = text between . ! ? or a line end, so one negation cannot cover another line.
export function findHits(text, file = '') {
  const hits = []
  text.split(/\r?\n/).forEach((line, i) => {
    for (const piece of line.split(/(?<=[.!?])\s+/)) {
      for (const re of BANNED) {
        if (re.test(piece) && !NEGATION.test(piece)) hits.push(`${file}:${i + 1}: [${re.source}] ${piece.trim().slice(0, 110)}`)
      }
    }
  })
  return hits
}

test('displayed copy has no overclaiming wording', () => {
  const hits = []
  for (const d of DIRS) {
    for (const f of walk(join(ROOT, d))) hits.push(...findHits(readFileSync(f, 'utf8'), relative(ROOT, f).replaceAll('\\', '/')))
  }
  assert.equal(hits.length, 0, `Banned wording found (${hits.length}):\n${hits.join('\n')}`)
})

test('guard catches a planted phrase and allows a negated one', () => {
  assert.equal(findHits('<p>Your final report is ready</p>').length, 1)
  assert.equal(findHits('It is not a final report, and never a clearance.').length, 0)
  assert.equal(findHits('We guarantee results').length, 1)
})

test('report screens and exports carry the neutral-evidence line', () => {
  const LINE = 'This is a neutral evidence report. It is not a final report, and it is not a health, clearance or compliance finding.'
  const lib = readFileSync(join(ROOT, 'lib/copy.ts'), 'utf8')
  assert.ok(lib.includes(LINE), 'neutral line constant missing or reworded')
  for (const f of ['components/report-document.tsx', 'components/colosseum-app.tsx']) {
    assert.match(readFileSync(join(ROOT, f), 'utf8'), /NEUTRAL_REPORT_LINE/, f)
  }
})

test('pricing copy shows only the ruled prices and no purchase path', () => {
  const copy = readFileSync(join(ROOT, 'lib/copy.ts'), 'utf8')
  assert.ok(copy.includes('A$660 per report, or A$440 for RestoreAssist customers. Includes the first finalised report and five revisions.'))
  assert.ok(copy.includes('Pricing is not yet open for purchase.'))
  assert.ok(copy.includes('GST status to be confirmed.'))
})
