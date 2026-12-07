import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { audit } from '@/lib/server/audit'
import { checkPassword, hashPassword, needsRehash, startSession } from '@/lib/server/auth'
import { assertSameOrigin, clientIp, handle, HttpError, rateLimit, readJson } from '@/lib/server/http'

export const runtime = 'nodejs'

const Body = z.object({ email: z.string().trim().toLowerCase().max(160), password: z.string().min(1).max(200) })
// Compared against when the email is unknown, so both paths take about the same time.
const DUMMY_HASH = '$2b$12$1bzyx85Lal69Pcq7U17mOeeSm0W.BM.sxGj97es1aACygEiGScNHG'

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const body = await readJson(request, Body)
  rateLimit(`login:${clientIp(request)}`, 20, 15 * 60 * 1000)
  rateLimit(`login:${body.email}`, 8, 15 * 60 * 1000)
  const user = await db.user.findUnique({ where: { email: body.email } })
  const ok = await checkPassword(body.password, user?.passwordHash ?? DUMMY_HASH)
  if (!user || !ok) {
    await audit('auth.login_failed', { request, organisationId: user?.organisationId, userId: user?.id, meta: { email: body.email } })
    throw new HttpError(401, 'That email and password don’t match.', 'bad_credentials')
  }
  // Upgrade old hashes quietly when the cost setting goes up.
  const rehash = needsRehash(user.passwordHash) ? { passwordHash: await hashPassword(body.password) } : {}
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), ...rehash } })
  await startSession(user)
  await audit('auth.login', { request, organisationId: user.organisationId, userId: user.id })
  return NextResponse.json({ ok: true, user: { id: user.id, email: user.email, name: user.name } })
})
