// Opens the Stripe customer portal for receipts, cards and monthly add-ons.
import { NextResponse } from 'next/server'
import { db } from '@/lib/server/db'
import { appUrl, stripe } from '@/lib/server/billing'
import { assertSameOrigin, handle, HttpError, requireUser } from '@/lib/server/http'

export const runtime = 'nodejs'

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  const org = await db.organisation.findUniqueOrThrow({ where: { id: user.organisationId } })
  if (!org.stripeCustomerId) throw new HttpError(404, 'No purchases yet')
  const portal = await stripe().billingPortal.sessions.create({ customer: org.stripeCustomerId, return_url: `${appUrl(request)}/dashboard/billing` })
  return NextResponse.json({ url: portal.url })
})
