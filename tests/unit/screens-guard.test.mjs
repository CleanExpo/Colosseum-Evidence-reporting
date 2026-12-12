// Screenshot guard (UNI-3897). The marketing page shows pictures of the app from public/screens. The copy
// scan reads source text only, so an old picture once kept the retired A$99 pack and the words "Final
// report" on the page. Every picture there must now come from scripts/capture-screens.mjs, which records
// the picture's hash and the words on the captured screen in public/screens/manifest.json. This test
// fails when a picture is not in the manifest, when its bytes differ from the recorded hash, or when the
// recorded words break the neutral-report wording rules.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findHits } from '../../lib/wording-guard.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DIR = join(ROOT, 'public/screens')
const MANIFEST = join(DIR, 'manifest.json')
const IMAGE = /\.(webp|png|jpe?g|gif|avif)$/i

function manifest() {
  assert.ok(existsSync(MANIFEST), 'public/screens/manifest.json is missing: run scripts/capture-screens.mjs')
  return JSON.parse(readFileSync(MANIFEST, 'utf8')).screens
}

test('every picture in public/screens was captured by the script, byte for byte', () => {
  const byFile = new Map(manifest().map(s => [s.file, s]))
  const images = readdirSync(DIR).filter(n => IMAGE.test(n))
  assert.ok(images.length > 0, 'no pictures found in public/screens')
  for (const name of images) {
    const entry = byFile.get(name)
    assert.ok(entry, `public/screens/${name} is not in the manifest: capture it with scripts/capture-screens.mjs`)
    const sha = createHash('sha256').update(readFileSync(join(DIR, name))).digest('hex')
    assert.equal(sha, entry.sha256, `public/screens/${name} changed after capture: recapture it`)
  }
  for (const name of byFile.keys()) assert.ok(images.includes(name), `manifest lists a missing picture: ${name}`)
})

test('the words on every captured screen pass the neutral-report wording rules', () => {
  for (const s of manifest()) {
    assert.ok(typeof s.text === 'string' && s.text.length > 200, `no screen text recorded for ${s.file}`)
    const hits = findHits(s.text, `public/screens/${s.file}`)
    assert.equal(hits.length, 0, `Banned wording on screen ${s.file}:\n${hits.join('\n')}`)
  }
})

test('every screen the marketing page shows is a captured picture', () => {
  const site = readFileSync(join(ROOT, 'components/marketing-site.tsx'), 'utf8')
  const used = [...site.matchAll(/\/screens\/([\w.-]+)/g)].map(m => m[1])
  assert.ok(used.length >= 4, 'expected the marketing page to show the app screens')
  const files = new Set(manifest().map(s => s.file))
  for (const f of used) assert.ok(files.has(f), `marketing page shows /screens/${f}, which is not a captured picture`)
})

test('the screen-text check catches the wording the old pictures carried', () => {
  // Text read from the pictures that were on the page before UNI-3897.
  assert.ok(findHits('Export your first report\nA free watermarked draft or a professional PDF.').length > 0)
  assert.ok(findHits('A A$99 pack gives you 50 watermark-free reports').length > 0)
  assert.ok(findHits('Final report preview').length > 0)
})
