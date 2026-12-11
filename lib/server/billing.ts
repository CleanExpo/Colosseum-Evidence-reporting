import 'server-only'
import Stripe from 'stripe'
import { db } from '@/lib/server/db'
import { ADD_ONS, PRO_PACK, TOP_UPS } from '@/lib/demo-data'
import { audit } from '@/lib/server/audit'
import { env } from '@/lib/server/env'
import { HttpError } from '@/lib/server/http'
import { PRICING_STATUS } from '@/lib/copy'
import { log } from '@/lib/server/log'

// Prices live here on the server. The browser only ever sends an item id.
export type CatalogueItem = { id: string; name: string; credits: number; priceCents: number; recurring: boolean; description: string }

export const CATALOGUE: Record<string, CatalogueItem> = Object.fromEntries([
  { id: PRO_PACK.id, name: PRO_PACK.name, credits: PRO_PACK.credits, priceCents: PRO_PACK.price * 100, recurring: false, description: `${PRO_PACK.credits} watermark-free report exports` },
  ...TOP_UPS.map(t => ({ id: t.id, name: t.name, credits: t.credits, priceCents: t.price * 100, recurring: false, description: `${t.credits} report credits` })),
  ...ADD_ONS.map(a => ({ id: a.id, name: a.name, credits: 0, priceCents: a.price * 100, recurring: a.cadence === 'per month', description: a.detail })),
].map(i => [i.id, i]))

// No sale to anyone until two written hygienist sign-offs are logged and Phill gives release authority.
// The one owner of that rule. Routes never read SALES_OPEN themselves.
export const salesOpen = () => env().SALES_OPEN === 'true'
export function assertSalesOpen() {
  if (!salesOpen()) throw new HttpError(403, PRICING_STATUS, 'sales_closed')
}

let client: Stripe | null = null
function stripeClient() {
  const key = env().STRIPE_SECRET_KEY
  if (!key) throw new HttpError(503, 'Payments are not set up yet. Add STRIPE_SECRET_KEY on the server.', 'stripe_not_configured')
  client ??= new Stripe(key, { maxNetworkRetries: 2, timeout: 20_000, appInfo: { name: 'Colosseum' } })
  return client
}

// Every outbound Stripe call goes through here, so no route can reach Stripe while sales are closed.
// (A per-route check missed the billing portal; the gate now sits on the only door to the client.)
export function stripe() {
  assertSalesOpen()
  return stripeClient()
}

// Webhook signature checks run locally and make no call to Stripe. They keep working while sales are
// closed, so refunds and expiries still settle and closed-sales completions can be told to retry.
export function verifyStripeWebhook(raw: string, signature: string, secret: string) {
  return stripeClient().webhooks.constructEvent(raw, signature, secret)
}

export const appUrl = (request: Request) => (env().APP_URL || new URL(request.url).origin).replace(/\/$/, '')

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === 'string' ? v : v?.id ?? null)

// Marks a paid Checkout Session as fulfilled exactly once, from the webhook or the return page, whichever comes first.
export async function fulfilCheckout(session: Stripe.Checkout.Session) {
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') return { fulfilled: false, reason: 'not_paid' as const }
  const payment = await db.payment.findUnique({ where: { stripeSessionId: session.id } })
  if (!payment) return { fulfilled: false, reason: 'unknown_session' as const }
  const item = CATALOGUE[payment.itemId]
  if (!item) return { fulfilled: false, reason: 'unknown_item' as const }
  const amountCents = session.amount_total ?? payment.amountCents

  const result = await db.$transaction(async tx => {
    const claimed = await tx.payment.updateMany({
      where: { id: payment.id, status: 'pending' },
      data: { status: 'paid', paidAt: new Date(), stripeSubscriptionId: idOf(session.subscription), stripePaymentIntentId: idOf(session.payment_intent), amountCents },
    })
    if (claimed.count === 0) return { fulfilled: false, reason: 'already_fulfilled' as const }
    const org = await tx.organisation.findUniqueOrThrow({ where: { id: payment.organisationId }, select: { addons: true } })
    await tx.organisation.update({
      where: { id: payment.organisationId },
      data: item.credits ? { credits: { increment: item.credits } } : { addons: Array.from(new Set([...org.addons, item.id])) },
    })
    await tx.creditLedger.create({ data: { organisationId: payment.organisationId, kind: item.credits ? 'purchase' : 'addon', label: item.name, credits: item.credits, amountCents, paymentId: payment.id } })
    return { fulfilled: true as const, reason: 'ok' as const }
  })
  if (result.fulfilled) {
    log.info('Checkout fulfilled', { paymentId: payment.id, item: item.id, amountCents })
    await audit('billing.paid', { organisationId: payment.organisationId, meta: { paymentId: payment.id, item: item.id, credits: item.credits, amountCents } })
  }
  return result
}

// A full refund takes back what the purchase gave. Credits already spent stay spent, so the balance never goes below zero.
export async function refundPayment(charge: Stripe.Charge) {
  const paymentIntentId = idOf(charge.payment_intent)
  if (!paymentIntentId) return { refunded: false, reason: 'no_payment_intent' as const }
  const payment = await db.payment.findUnique({ where: { stripePaymentIntentId: paymentIntentId } })
  if (!payment) return { refunded: false, reason: 'unknown_payment' as const }
  if (!charge.refunded) {
    log.info('Partial refund recorded in Stripe only', { paymentId: payment.id, amountRefunded: charge.amount_refunded })
    return { refunded: false, reason: 'partial' as const }
  }
  const item = CATALOGUE[payment.itemId]

  const result = await db.$transaction(async tx => {
    const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: 'paid' }, data: { status: 'refunded', refundedAt: new Date() } })
    if (claimed.count === 0) return { refunded: false, reason: 'not_paid' as const, taken: 0 }
    const org = await tx.organisation.findUniqueOrThrow({ where: { id: payment.organisationId }, select: { credits: true, addons: true } })
    const taken = Math.min(org.credits, payment.credits)
    await tx.organisation.update({
      where: { id: payment.organisationId },
      data: { credits: { decrement: taken }, addons: item && !item.credits ? org.addons.filter(a => a !== item.id) : org.addons },
    })
    await tx.creditLedger.create({ data: { organisationId: payment.organisationId, kind: 'refund', label: `Refund · ${payment.itemName}`, credits: -taken, amountCents: -charge.amount_refunded, paymentId: payment.id } })
    return { refunded: true as const, reason: 'ok' as const, taken }
  })
  if (result.refunded) {
    log.info('Payment refunded', { paymentId: payment.id, creditsTaken: result.taken })
    await audit('billing.refunded', { organisationId: payment.organisationId, meta: { paymentId: payment.id, item: payment.itemId, creditsTaken: result.taken, amountCents: charge.amount_refunded } })
  }
  return result
}

export async function cancelSubscriptionAddon(subscriptionId: string) {
  const payment = await db.payment.findUnique({ where: { stripeSubscriptionId: subscriptionId } })
  if (!payment) return
  const org = await db.organisation.findUniqueOrThrow({ where: { id: payment.organisationId }, select: { addons: true } })
  if (!org.addons.includes(payment.itemId)) return
  await db.organisation.update({ where: { id: payment.organisationId }, data: { addons: org.addons.filter(a => a !== payment.itemId) } })
  await audit('billing.addon_cancelled', { organisationId: payment.organisationId, meta: { item: payment.itemId, subscriptionId } })
}
