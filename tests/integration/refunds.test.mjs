// Refunds take back what a purchase gave, never more, and only once.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { register, orgIdOf, credits, pendingPayment, payment, signedEvent, sendWebhook, completedSession, db, uid, closeDb } from './helpers.mjs'
after(closeDb)

async function paidBuyer() {
  const r = await register(); const org = await orgIdOf(r.email); const session = await pendingPayment(org)
  const pi = `pi_test_fictional_${uid()}`
  await sendWebhook(signedEvent('checkout.session.completed', completedSession(session, { payment_intent: pi })))
  assert.equal(await credits(org), 50)
  return { ...r, org, session, pi }
}
const charge = (pi, extra = {}) => ({ id: `ch_test_fictional_${uid()}`, object: 'charge', payment_intent: pi, refunded: true, amount: 9900, amount_refunded: 9900, ...extra })

test('a full refund takes back the credits and marks the payment refunded', async () => {
  const { org, session, pi } = await paidBuyer()
  assert.equal((await sendWebhook(signedEvent('charge.refunded', charge(pi)))).status, 200)
  assert.equal(await credits(org), 0)
  assert.equal((await payment(session)).status, 'refunded')
  const rows = (await db().query('SELECT kind, credits, "amountCents" FROM "CreditLedger" WHERE "organisationId" = $1 ORDER BY "createdAt"', [org])).rows
  assert.deepEqual(rows.map(r => [r.kind, r.credits, r.amountCents]), [['purchase', 50, 9900], ['refund', -50, -9900]])
})

test('a partial refund changes no credits', async () => {
  const { org, session, pi } = await paidBuyer()
  await sendWebhook(signedEvent('charge.refunded', charge(pi, { refunded: false, amount_refunded: 2000 })))
  assert.equal(await credits(org), 50)
  assert.equal((await payment(session)).status, 'paid')
})

test('a refund after credits were spent never takes the balance below zero', async () => {
  const { client, org, pi } = await paidBuyer()
  for (let i = 0; i < 3; i++) assert.equal((await client.call('/api/reports/export', { method: 'POST', json: { jobRef: 'CL-2025-041', mode: 'professional' } })).status, 200)
  assert.equal(await credits(org), 47)
  await sendWebhook(signedEvent('charge.refunded', charge(pi)))
  assert.equal(await credits(org), 0)
  const refund = (await db().query('SELECT credits FROM "CreditLedger" WHERE "organisationId" = $1 AND kind = \'refund\'', [org])).rows[0]
  assert.equal(refund.credits, -47)
})

test('the same refund delivered twice is applied once', async () => {
  const { org, pi } = await paidBuyer()
  const ev = signedEvent('charge.refunded', charge(pi))
  await sendWebhook(ev)
  await sendWebhook(signedEvent('charge.refunded', charge(pi))) // a second, different event for the same charge
  await sendWebhook(ev)
  const n = (await db().query('SELECT count(*)::int AS n FROM "CreditLedger" WHERE "organisationId" = $1 AND kind = \'refund\'', [org])).rows[0].n
  assert.equal(n, 1)
  assert.equal(await credits(org), 0)
})

test('a refund for an unknown payment is accepted and changes nothing', async () => {
  const { org } = await paidBuyer()
  const r = await sendWebhook(signedEvent('charge.refunded', charge(`pi_test_fictional_unknown_${uid()}`)))
  assert.equal(r.status, 200)
  assert.equal(await credits(org), 50)
})
