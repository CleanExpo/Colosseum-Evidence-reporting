// Captures the four app screens the marketing page shows (UNI-3897), from the built-in demo, which runs on
// fictional data. Writes public/screens/<name>.webp at 1440x900 and public/screens/manifest.json with each
// picture's sha256 and the words on its screen. Refuses to write anything when a screen's words break the
// neutral-report wording rules. tests/unit/screens-guard.test.mjs checks the result.
//
// Run against a running app:  BASE_URL=http://localhost:3000 node scripts/capture-screens.mjs
// Needs playwright-core (a dev dependency) and a Chromium that Playwright can launch; set CHROME_PATH to a
// browser binary if Playwright's own download is not present.
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { findHits } from '../lib/wording-guard.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BASE = process.env.BASE_URL || 'http://localhost:3000'
const SIZE = { width: 1440, height: 900 }
const SCREENS = [
  { file: 'overview.webp', nav: 'Overview' },
  { file: 'timeline.webp', nav: 'Timeline' },
  { file: 'findings.webp', nav: 'Findings & analysis' },
  { file: 'report.webp', nav: 'Report builder' },
]

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const out = []
try {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 })
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Try the live demo/ }).first().click()
  await page.getByText('Skip setup').click({ timeout: 5000 }).catch(() => {})
  for (const s of SCREENS) {
    await page.getByRole('button', { name: new RegExp('^' + s.nav.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')) }).first().click()
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(700)
    const text = await page.evaluate(() => document.body.innerText)
    const hits = findHits(text, `public/screens/${s.file}`)
    if (hits.length) throw new Error(`Screen ${s.file} carries banned wording; nothing written:\n${hits.join('\n')}`)
    const png = await page.screenshot({ type: 'png' })
    const webp = await sharp(png).webp({ quality: 86 }).toBuffer()
    out.push({ ...s, webp, text })
  }
} finally {
  await browser.close()
}
const screens = []
for (const s of out) {
  writeFileSync(join(ROOT, 'public/screens', s.file), s.webp)
  screens.push({ file: s.file, sha256: createHash('sha256').update(s.webp).digest('hex'), width: SIZE.width, height: SIZE.height, source: `demo: ${s.nav}`, text: s.text })
}
writeFileSync(join(ROOT, 'public/screens/manifest.json'), JSON.stringify({ capturedBy: 'scripts/capture-screens.mjs', screens }, null, 2) + '\n')
console.log(`Captured ${screens.length} screens: ${screens.map(s => s.file).join(', ')}`)
