// Called when the buyer lands back on /dashboard/billing. Fulfils straight away if the webhook hasn't arrived yet.
import { NextResponse } from 'next/server'
import { db } from '@/lib/server/db'
import { assertSalesOpen, fulfilCheckout, stripe } from '@/lib/server/billing'
import { handle, HttpError, requireUser } from '@/lib/server/http'
import { billingState } from '@/lib/server/workspace'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = handle(async (request: Request) => {
  const user = await requireUser()
  // Closed sales: no Stripe call and no database write, so a pending payment cannot be fulfilled from the return page.
  assertSalesOpen()
  const sessionId = new URL(request.url).searchParams.get('session_id')
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new HttpError(400, 'Missing session id')
  const payment = await db.payment.findUnique({ where: { stripeSessionId: sessionId } })
  if (!payment || payment.organisationId !== user.organisationId) throw new HttpError(404, 'Payment not found')
  if (payment.status === 'pending') {
    const session = await stripe().checkout.sessions.retrieve(sessionId)
    await fulfilCheckout(session)
  }
  const fresh = await db.payment.findUniqueOrThrow({ where: { id: payment.id } })
  return NextResponse.json({ status: fresh.status, item: fresh.itemName, credits: fresh.credits, billing: await billingState(user.organisationId) })
})
