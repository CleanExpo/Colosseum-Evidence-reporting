// Starts a Stripe Checkout Session for a catalogue item.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { audit } from '@/lib/server/audit'
import { appUrl, CATALOGUE, stripe } from '@/lib/server/billing'
import { PRICING_STATUS } from '@/lib/copy'
import { env } from '@/lib/server/env'
import { assertSameOrigin, handle, HttpError, rateLimit, readJson, requireUser } from '@/lib/server/http'

export const runtime = 'nodejs'

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  // No sale to anyone until Phill gives release authority. Checked before any Stripe or database write.
  if (env().SALES_OPEN !== 'true') throw new HttpError(403, PRICING_STATUS, 'sales_closed')
  rateLimit(`checkout:${user.organisationId}`, 20, 60 * 60 * 1000)
  const { itemId } = await readJson(request, z.object({ itemId: z.string().max(40) }))
  const item = CATALOGUE[itemId]
  if (!item) throw new HttpError(404, 'Unknown item')
  const org = await db.organisation.findUniqueOrThrow({ where: { id: user.organisationId } })
  if (!item.credits && org.addons.includes(item.id)) throw new HttpError(409, `${item.name} is already active`)

  const s = stripe()
  let customerId = org.stripeCustomerId
  if (!customerId) {
    const customer = await s.customers.create({ email: user.email, name: org.name, metadata: { organisationId: org.id } })
    customerId = customer.id
    await db.organisation.update({ where: { id: org.id }, data: { stripeCustomerId: customerId } })
  }
  const base = appUrl(request)
  const metadata = { organisationId: org.id, userId: user.id, itemId: item.id }
  const session = await s.checkout.sessions.create({
    mode: item.recurring ? 'subscription' : 'payment',
    customer: customerId,
    client_reference_id: org.id,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'aud',
        unit_amount: item.priceCents,
        product_data: { name: `Colosseum · ${item.name}`, description: item.description },
        ...(item.recurring ? { recurring: { interval: 'month' as const } } : {}),
      },
    }],
    metadata,
    ...(item.recurring ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
    allow_promotion_codes: true,
    billing_address_collection: 'auto',
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    success_url: `${base}/dashboard/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/dashboard/billing?checkout=cancelled`,
  })
  await db.payment.create({ data: { organisationId: org.id, stripeSessionId: session.id, itemId: item.id, itemName: item.name, credits: item.credits, amountCents: item.priceCents } })
  if (!session.url) throw new HttpError(502, 'Stripe did not return a checkout link')
  await audit('billing.checkout_started', { request, organisationId: org.id, userId: user.id, meta: { item: item.id, session: session.id } })
  return NextResponse.json({ url: session.url })
})
