// Stripe webhook: signature checks and exactly-once fulfilment. Events are signed locally with the
// harness's test secret; no call is made to Stripe.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { BASE, register, orgIdOf, credits, pendingPayment, payment, signedEvent, sendWebhook, completedSession, db, closeDb } from './helpers.mjs'
after(closeDb)

async function buyer() { const r = await register(); const org = await orgIdOf(r.email); return { ...r, org, session: await pendingPayment(org) } }

test('a webhook without a signature is refused', async () => {
  const r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', body: '{}' })
  assert.equal(r.status, 400)
})

test('a webhook with a wrong signature is refused and changes nothing', async () => {
  const { org, session } = await buyer()
  const ev = signedEvent('checkout.session.completed', completedSession(session))
  const r = await sendWebhook({ payload: ev.payload, header: ev.header.replace(/v1=[0-9a-f]+/, 'v1=' + '0'.repeat(64)) })
  assert.equal(r.status, 400)
  assert.equal(await credits(org), 0)
  assert.equal((await payment(session)).status, 'pending')
})

test('a completed checkout credits the business once and records it', async () => {
  const { org, session } = await buyer()
  const r = await sendWebhook(signedEvent('checkout.session.completed', completedSession(session)))
  assert.equal(r.status, 200)
  assert.equal(await credits(org), 50)
  assert.equal((await payment(session)).status, 'paid')
  const ledger = (await db().query('SELECT kind, credits FROM "CreditLedger" WHERE "organisationId" = $1', [org])).rows
  assert.deepEqual(ledger.map(l => [l.kind, l.credits]), [['purchase', 50]])
})

test('the same event delivered twice is applied once', async () => {
  const { org, session } = await buyer()
  const ev = signedEvent('checkout.session.completed', completedSession(session))
  assert.equal((await sendWebhook(ev)).status, 200)
  const again = await sendWebhook(ev)
  assert.equal(again.status, 200)
  assert.equal(again.data.duplicate, true)
  assert.equal(await credits(org), 50)
})

test('two different events for the same checkout credit once', async () => {
  const { org, session } = await buyer()
  await sendWebhook(signedEvent('checkout.session.completed', completedSession(session)))
  await sendWebhook(signedEvent('checkout.session.async_payment_succeeded', completedSession(session)))
  assert.equal(await credits(org), 50)
})

test('five copies of one event arriving at the same moment credit once', async () => {
  const { org, session } = await buyer()
  const ev = signedEvent('checkout.session.completed', completedSession(session))
  const results = await Promise.all(Array.from({ length: 5 }, () => sendWebhook(ev)))
  assert.ok(results.every(r => r.status === 200), JSON.stringify(results.map(r => r.status)))
  assert.equal(await credits(org), 50)
  const ledger = (await db().query('SELECT count(*)::int AS n FROM "CreditLedger" WHERE "organisationId" = $1', [org])).rows[0].n
  assert.equal(ledger, 1)
})

test('an unpaid checkout does not credit', async () => {
  const { org, session } = await buyer()
  await sendWebhook(signedEvent('checkout.session.completed', completedSession(session, { payment_status: 'unpaid' })))
  assert.equal(await credits(org), 0)
  assert.equal((await payment(session)).status, 'pending')
})

test('an expired checkout is marked cancelled and never credits', async () => {
  const { org, session } = await buyer()
  await sendWebhook(signedEvent('checkout.session.expired', completedSession(session, { payment_status: 'unpaid' })))
  assert.equal((await payment(session)).status, 'cancelled')
  await sendWebhook(signedEvent('checkout.session.completed', completedSession(session)))
  assert.equal(await credits(org), 0)
})
