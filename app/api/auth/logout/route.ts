import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { audit } from '@/lib/server/audit'
import { endSession, getSessionUser } from '@/lib/server/auth'
import { assertSameOrigin, handle } from '@/lib/server/http'

export const runtime = 'nodejs'

// POST { everywhere: true } also signs out every other device by bumping the token version.
export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const body = z.object({ everywhere: z.boolean().optional() }).safeParse(await request.json().catch(() => ({})))
  const everywhere = body.success && body.data.everywhere === true
  const user = await getSessionUser().catch(() => null)
  if (user && everywhere) await db.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } })
  await endSession()
  if (user) await audit(everywhere ? 'auth.logout_everywhere' : 'auth.logout', { request, organisationId: user.organisationId, userId: user.id })
  return NextResponse.json({ ok: true })
})
