// Stripe webhook: signature checks and exactly-once fulfilment. Events are signed locally with the
// harness's test secret; no call is made to Stripe.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { BASE, closedClient, sendWebhookClosed, register, orgIdOf, credits, pendingPayment, payment, paymentCount, signedEvent, sendWebhook, completedSession, db, uid, closeDb } from './helpers.mjs'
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

// Founder ruling: no sale to anyone until Phill gives release authority. The tests below run against the
// second server the harness starts with SALES_OPEN=false (same build, same database).
const CLOSED_ERROR = 'Pricing is not yet open for purchase.'
const eventRows = async id => (await db().query('SELECT count(*)::int AS n FROM "StripeEvent" WHERE id = $1', [id])).rows[0].n

test('closed server: checkout is closed for every catalogue item: 403 sales_closed, no payment row, no Stripe call', async () => {
  const client = closedClient()
  const { email } = await register(client)
  const org = await orgIdOf(email)
  for (const itemId of ['pack-50', 'topup-10', 'topup-25', 'branding', 'seat', 'onboarding', 'priority']) {
    const r = await client.call('/api/billing/checkout', { method: 'POST', json: { itemId } })
    assert.equal(r.status, 403, `${itemId}: ${JSON.stringify(r.data)}`)
    assert.equal(r.data.code, 'sales_closed')
    assert.equal(r.data.error, CLOSED_ERROR)
  }
  assert.equal(await paymentCount(org), 0)
  // A Stripe customer is created before the session; it must not exist either.
  const c = await db().query('SELECT "stripeCustomerId" FROM "Organisation" WHERE id = $1', [org])
  assert.equal(c.rows[0].stripeCustomerId, null)
})

for (const type of ['checkout.session.completed', 'checkout.session.async_payment_succeeded']) {
  test(`closed server: a ${type} event is refused with 503 sales_closed and fulfils nothing`, async () => {
    const { org, session } = await buyer()
    const ev = signedEvent(type, completedSession(session))
    const r = await sendWebhookClosed(ev)
    assert.equal(r.status, 503)
    assert.equal(r.data.code, 'sales_closed')
    assert.equal(await credits(org), 0)
    assert.equal((await payment(session)).status, 'pending')
    assert.equal(await eventRows(ev.id), 0, 'the event must not be recorded as processed, so Stripe retries it')
    const ledger = (await db().query('SELECT count(*)::int AS n FROM "CreditLedger" WHERE "organisationId" = $1', [org])).rows[0].n
    assert.equal(ledger, 0)
    // After release, Stripe's retry of the very same event is fulfilled.
    assert.equal((await sendWebhook(ev)).status, 200)
    assert.equal(await credits(org), 50)
    assert.equal((await payment(session)).status, 'paid')
  })
}

test('closed server: a bad signature is still refused first (400, not 503)', async () => {
  const { session } = await buyer()
  const ev = signedEvent('checkout.session.completed', completedSession(session))
  const r = await sendWebhookClosed({ payload: ev.payload, header: ev.header.replace(/v1=[0-9a-f]+/, 'v1=' + '0'.repeat(64)) })
  assert.equal(r.status, 400)
  assert.equal(r.data.code, 'bad_signature')
})

test('closed server: confirm returns 403 sales_closed and changes nothing', async () => {
  const client = closedClient()
  const { email } = await register(client)
  const org = await orgIdOf(email)
  const session = await pendingPayment(org)
  const r = await client.call(`/api/billing/confirm?session_id=${session}`)
  assert.equal(r.status, 403, JSON.stringify(r.data))
  assert.equal(r.data.code, 'sales_closed')
  assert.equal(r.data.error, CLOSED_ERROR)
  assert.equal(await credits(org), 0)
  assert.equal((await payment(session)).status, 'pending')
})

// Every outbound Stripe call goes through stripe(), which refuses while sales are closed (design fix after the
// portal route was found reaching Stripe: the gate lives in the one client factory, not in each route).
test('closed server: the billing portal makes no Stripe call for an existing customer (403 sales_closed)', async () => {
  const client = closedClient()
  const { email } = await register(client)
  const org = await orgIdOf(email)
  await db().query('UPDATE "Organisation" SET "stripeCustomerId" = $1 WHERE id = $2', [`cus_test_fictional_${uid()}`, org])
  const r = await client.call('/api/billing/portal', { method: 'POST', json: {} })
  assert.equal(r.status, 403, JSON.stringify(r.data))
  assert.equal(r.data.code, 'sales_closed')
  assert.equal(r.data.error, CLOSED_ERROR)
})

test('closed server: expiry and failure events still settle a pending payment', async () => {
  const a = await buyer()
  assert.equal((await sendWebhookClosed(signedEvent('checkout.session.expired', completedSession(a.session, { payment_status: 'unpaid' })))).status, 200)
  assert.equal((await payment(a.session)).status, 'cancelled')
  const b = await buyer()
  assert.equal((await sendWebhookClosed(signedEvent('checkout.session.async_payment_failed', completedSession(b.session, { payment_status: 'unpaid' })))).status, 200)
  assert.equal((await payment(b.session)).status, 'failed')
})

test('closed server: a refund still returns the money and takes back the credits', async () => {
  const { org, session } = await buyer()
  const pi = `pi_test_fictional_${uid()}`
  assert.equal((await sendWebhook(signedEvent('checkout.session.completed', completedSession(session, { payment_intent: pi })))).status, 200)
  assert.equal(await credits(org), 50)
  const r = await sendWebhookClosed(signedEvent('charge.refunded', { id: `ch_test_fictional_${uid()}`, object: 'charge', payment_intent: pi, refunded: true, amount: 9900, amount_refunded: 9900 }))
  assert.equal(r.status, 200)
  assert.equal(await credits(org), 0)
  assert.equal((await payment(session)).status, 'refunded')
})
