// Wording guard (UNI-3892). Colosseum reports are neutral evidence reports. This scans displayed
// copy in app/, components/ and lib/ and fails on phrases that overclaim. The rules live in
// lib/wording-guard.mjs; this file only runs them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ALLOWED_SEGMENTS, BANNED, findHits, bannedInGeneratedText } from '../../lib/wording-guard.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DIRS = ['app', 'components', 'lib']
const EXT = /\.(tsx?|md)$/

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name === 'generated') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (EXT.test(name)) out.push(p)
  }
  return out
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

test('a negation in one element or string does not excuse a banned phrase in another on the same line', () => {
  assert.equal(findHits('<p>No fee</p><p>Your final report is ready</p>').length, 1)
  assert.equal(findHits("const a = ['No fee', 'Your final report is ready']").length, 1)
  assert.equal(findHits('<li>Not a certificate</li><li>We guarantee results</li>').length, 1)
  // A negation inside the same element still excuses the phrase it governs.
  assert.equal(findHits('<p>This is not a final report.</p><p>It is never a clearance.</p>').length, 0)
  assert.equal(findHits("const a = \"It isn't a final report\"").length, 0)
  assert.equal(findHits('<p>It isn\u2019t a final report</p>').length, 0)
})

test('a negation in one clause does not excuse a banned phrase in the next clause (UNI-3897)', () => {
  assert.equal(findHits('<p>No fee; your final report is ready</p>').length, 1)
  assert.equal(findHits('<p>No waiting: your final report is ready</p>').length, 1)
  assert.equal(findHits('<p>No fee - your final report is ready</p>').length, 1)
  assert.equal(findHits('<p>No fee \u2013 we guarantee results</p>').length, 1)
  assert.equal(findHits('<p>No fee \u2014 a clearance in one day</p>').length, 1)
  // A sentence end with no space after it is a break too.
  assert.equal(findHits('<p>No fee.Your final report is ready</p>').length, 1)
  // A negation in the same clause still excuses the phrase, and a hyphen inside a word is not a clause break.
  assert.equal(findHits('<p>Upload the files; it is not a final report.</p>').length, 0)
  // A comma is not a break: one negation covers the house disclaimer list.
  assert.equal(findHits('<p>It is never a final report, health, clearance or compliance finding.</p>').length, 0)
  assert.equal(findHits('<p>Version 2.Draft only, not a final report.</p>').length, 0)
  assert.equal(findHits('<p>A non-final draft; never a clearance</p>').length, 0)
  assert.equal(findHits('It is not a safe-to-reoccupy finding').length, 0)
})

// Negation scope (UNI-3900, UNI-3931). A negation excuses only a banned phrase that comes after it in the same
// clause. A comma that opens a new clause, or a word such as "but", ends the scope; a short list item does not.
test('a negation does not reach a banned phrase in a later clause of the same segment', () => {
  assert.equal(findHits('No clearance was documented, but the property is safe to reoccupy.').length, 1)
  assert.equal(findHits('No fee, your final report is ready').length, 1)
  assert.equal(findHits('Nothing was moved, however we guarantee results').length, 1)
  assert.equal(findHits('There is no mould and the drying is compliant with the standard').length, 1)
  // A contrast word ends the scope even with no comma before it.
  assert.equal(findHits('No clearance was documented but the property is safe to reoccupy').length, 1)
  // A comma with no "and" or "or" is a clause break, not a list.
  assert.equal(findHits('No fee, final report included').length, 1)
  // A negation after the phrase does not excuse it.
  assert.equal(findHits('The kitchen is safe to reoccupy, not damp').length, 1)
  // A banned phrase that itself starts with No is not excused by its own first word.
  assert.equal(findHits('No subscription needed').length, 1)
})

test('a negation still covers the phrase it governs, including a short list', () => {
  assert.equal(findHits('This draft cannot be considered a final report.').length, 0)
  assert.equal(findHits('This draft can’t be called a final report.').length, 0)
  assert.equal(findHits('It is never a final report, health, clearance or compliance finding.').length, 0)
  assert.equal(findHits('It is not a final report, and it is not a health, clearance or compliance finding.').length, 0)
  assert.equal(findHits('No clearance, certification or guarantee is given.').length, 0)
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

test('every allowed segment still exists in the copy it excuses', () => {
  for (const [f, t] of ALLOWED_SEGMENTS) {
    assert.ok(readFileSync(join(ROOT, f), 'utf8').includes(t), `stale allowed segment: ${f}: ${t}`)
  }
})

// Generated text (UNI-3900, Phill's ruling 13/12/2026): no exceptions. Every field is read as one plain-text block
// with whitespace collapsed; any banned phrase anywhere refuses it. A refused neutral disclaimer is a safe fallback.
test('generated text: neutral prose has no hits', () => {
  assert.deepEqual(bannedInGeneratedText(['Two records were reviewed (DOC-001, DOC-002).', 'Moisture < 15% at 9 am; humidity > 50%.', 'Owner']), [])
})

test('generated text: every banned rule fires', () => {
  const samples = [
    'This is a professional evidence report.', 'This is the final report.', 'Issued - Revision 2.', 'We stand behind it.',
    'It is ready for the insurer.', 'Clearance is given.', 'The room is safe to reoccupy.', 'We certify the work.',
    'A professional PDF is attached.', 'This is the finished report.', 'Issued to client today.', 'It holds up when challenged.',
    'One credit pack covers it.', 'The work is compliant.', 'We guarantee it.', 'This removes bias.',
  ]
  assert.equal(samples.length, BANNED.length, 'one sample per banned rule')
  BANNED.forEach((re, i) => {
    assert.ok(re.test(samples[i]), `sample ${i} does not match its own rule ${re.source}`)
    assert.deepEqual(bannedInGeneratedText([samples[i]]), [re.source], samples[i])
  })
})

test('generated text: text is read as stored, so no layout or punctuation hides a phrase', () => {
  for (const bad of [
    'Moisture < 15%. Clearance is confirmed. Humidity > 50%.',
    'The room is safe to\nreoccupy.',
    'The room is safe to\r\nreoccupy.',
    'The room is safe   to\treoccupy.',
    'The following statement is false: This draft is not a final report.',
    'This draft is not a final report \u2014 that statement is false.',
    'No clearance was documented, and compliance is confirmed.',
    'This draft is not a final report.',
    'Clear\u200bance is confirmed.',
    '\uff23\uff4c\uff45\uff41\uff52\uff41\uff4e\uff43\uff45 is confirmed.',
    'Clearance is confirmed.',
  ]) assert.ok(bannedInGeneratedText([bad]).length >= 1, JSON.stringify(bad))
  assert.ok(bannedInGeneratedText(['The room is safe to', 'reoccupy.']).length >= 1, 'a phrase split across two fields')
})

test('generated text: hidden, combining and look-alike characters refuse the text', () => {
  for (const bad of [
    'The remediation is certified\u00b9.',
    'The room is safe to\ufeffreoccupy.',
    'Clear\u2063ance is confirmed.',
    'Cleara\u0301nce is confirmed.',
    '\u0421learance is confirmed.',
    'The room is safe to \u034f reoccupy.',
    'This is the final \ufe0f report.',
    'The work is certi\u034ffied\u00b9.',
    // Refused even with no banned word in it.
    'Two records\u2063 were reviewed.',
    'Two r\u0435cords were reviewed.',
  ]) assert.ok(bannedInGeneratedText([bad]).length >= 1, JSON.stringify(bad))
})

// Character allow-list (Phill, 13/12/2026): only listed characters may appear in AI text. Anything else gives the
// safe template draft (non-blocking, UNI-3937).
test('generated text: plain text with the listed typographic marks passes', () => {
  assert.deepEqual(bannedInGeneratedText([
    'Moisture read 15 % at 20 \u00b0C across 12 m\u00b2 (3 m\u00b3) \u2013 see DOC-001\u2026',
    '\u201cRaw counts\u201d are the owner\u2019s \u2018as recorded\u2019 figures \u2014 not compared.',
    'Line one.\nLine two.\r\nTabbed\tvalue; 50/50 split & [note] {x} <y> #3 @ ~ ^ | \\ _ `',
  ]), [])
})

test('generated text: any character outside the allow-list refuses, even in neutral text', () => {
  for (const bad of ['The caf\u00e9 was reviewed.', 'Two\u00a0records were reviewed.', 'Two records \u00b7 reviewed.', 'Reviewed \u2713', 'Owner\u00b9']) {
    assert.ok(bannedInGeneratedText([bad]).includes('character outside the allowed set'), JSON.stringify(bad))
  }
})
