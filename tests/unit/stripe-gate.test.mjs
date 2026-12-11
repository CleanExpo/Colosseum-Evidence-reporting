// Guard for UNI-3892: every outbound Stripe call must pass the sales rule. The rule lives in stripe()
// in lib/server/billing.ts, so no other file may build a Stripe client or reach around stripe().
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const OWNER = 'lib/server/billing.ts'
const ROOTS = ['app', 'lib', 'components']
const BYPASS = [/new\s+Stripe\s*\(/, /stripeClient\s*\(/, /\.webhooks\.constructEvent\s*\(/]

function files(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (name === 'node_modules' || name === 'generated') continue
    if (statSync(p).isDirectory()) out.push(...files(p))
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(p.replaceAll('\\', '/'))
  }
  return out
}

export function findStripeBypasses(entries) {
  const hits = []
  for (const [file, text] of entries) {
    if (file === OWNER) continue
    text.split('\n').forEach((line, i) => { for (const re of BYPASS) if (re.test(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`) })
  }
  return hits
}

test('only lib/server/billing.ts builds a Stripe client or checks webhook signatures', () => {
  const scanned = ROOTS.flatMap(r => files(r))
  assert.ok(scanned.length > 20, `scanned only ${scanned.length} files`)
  assert.ok(scanned.includes(OWNER), 'the owner file was not scanned')
  assert.deepEqual(findStripeBypasses(scanned.map(f => [f, readFileSync(f, 'utf8')])), [])
})

test('the guard catches a route that builds its own Stripe client (planted)', () => {
  const planted = [['app/api/billing/portal/route.ts', 'const s = new Stripe(key)\nawait s.billingPortal.sessions.create({})']]
  assert.equal(findStripeBypasses(planted).length, 1)
  assert.equal(findStripeBypasses([[OWNER, 'client ??= new Stripe(key)']]).length, 0)
})

test('stripe() refuses while sales are closed (the gate sits on the factory)', () => {
  const src = readFileSync(OWNER, 'utf8')
  const start = src.indexOf('export function stripe()'), end = src.indexOf('export function verifyStripeWebhook')
  assert.ok(start >= 0 && end > start, 'stripe() and verifyStripeWebhook() must both exist, in that order')
  const body = src.slice(start, end)
  assert.match(body, /assertSalesOpen\(\)/)
})
