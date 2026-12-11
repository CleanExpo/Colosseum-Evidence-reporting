// Stripe webhook. Point Stripe at /api/billing/webhook and set STRIPE_WEBHOOK_SECRET.
// Events: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed,
// checkout.session.expired, customer.subscription.deleted, charge.refunded, invoice.payment_failed.
import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { db } from '@/lib/server/db'
import { cancelSubscriptionAddon, fulfilCheckout, refundPayment, salesOpen, verifyStripeWebhook } from '@/lib/server/billing'
import { PRICING_STATUS } from '@/lib/copy'
import { env } from '@/lib/server/env'
import { fail, handle } from '@/lib/server/http'
import { log } from '@/lib/server/log'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = handle(async (request: Request) => {
  const secret = env().STRIPE_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  if (!secret) return fail(503, 'Webhook not configured', 'webhook_not_configured')
  if (!signature) return fail(400, 'Missing Stripe signature', 'bad_signature')
  const raw = await request.text()
  let event: Stripe.Event
  try {
    event = verifyStripeWebhook(raw, signature, secret)
  } catch (error) {
    log.warn('Stripe signature check failed', { message: (error as Error).message })
    return fail(400, 'Bad signature', 'bad_signature')
  }

  // Stripe retries and can deliver the same event twice. Skip anything already handled.
  if (await db.stripeEvent.findUnique({ where: { id: event.id } })) {
    log.debug('Stripe event already processed', { id: event.id, type: event.type })
    return NextResponse.json({ received: true, duplicate: true })
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      // Closed sales: do not fulfil and write nothing (not even the processed-event row), so Stripe retries later.
      if (!salesOpen()) {
        log.warn('Stripe checkout event held: sales are closed', { id: event.id, type: event.type })
        return fail(503, PRICING_STATUS, 'sales_closed')
      }
      await fulfilCheckout(event.data.object)
      break
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed':
      await db.payment.updateMany({ where: { stripeSessionId: event.data.object.id, status: 'pending' }, data: { status: event.type === 'checkout.session.expired' ? 'cancelled' : 'failed' } })
      break
    case 'customer.subscription.deleted':
      await cancelSubscriptionAddon(event.data.object.id)
      break
    case 'charge.refunded':
      await refundPayment(event.data.object)
      break
    case 'invoice.payment_failed':
      log.warn('Subscription invoice payment failed', { invoice: event.data.object.id, customer: event.data.object.customer })
      break
    default:
      log.debug('Stripe event ignored', { type: event.type })
  }

  // Recorded after handling, so a crash mid-way lets Stripe's retry try again. The handlers are idempotent too.
  await db.stripeEvent.create({ data: { id: event.id, type: event.type } }).catch((e: { code?: string }) => { if (e?.code !== 'P2002') throw e })
  log.info('Stripe event processed', { id: event.id, type: event.type })
  return NextResponse.json({ received: true })
})
