import { NextResponse } from 'next/server'
import { handle, requireUser } from '@/lib/server/http'
import { billingState } from '@/lib/server/workspace'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  const user = await requireUser()
  return NextResponse.json({ billing: await billingState(user.organisationId), stripeReady: !!process.env.STRIPE_SECRET_KEY })
})
