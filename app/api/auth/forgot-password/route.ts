// Starts a password reset. Always answers the same way, so it can't be used to find out who has an account.
import { createHash, randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { audit } from '@/lib/server/audit'
import { appUrl } from '@/lib/server/billing'
import { db } from '@/lib/server/db'
import { resetPasswordEmail, sendEmail } from '@/lib/server/email'
import { assertSameOrigin, clientIp, handle, rateLimit, readJson } from '@/lib/server/http'
import { log } from '@/lib/server/log'

export const runtime = 'nodejs'

const Body = z.object({ email: z.email('Enter a valid email address').max(160).transform(e => e.toLowerCase().trim()) })
export const RESET_TTL_MS = 60 * 60 * 1000

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  rateLimit(`forgot:${clientIp(request)}`, 10, 60 * 60 * 1000)
  const { email } = await readJson(request, Body)
  rateLimit(`forgot:${email}`, 3, 60 * 60 * 1000)

  const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, organisationId: true } })
  if (user) {
    const token = randomBytes(32).toString('base64url')
    await db.$transaction([
      db.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
      db.passwordResetToken.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + RESET_TTL_MS) } }),
    ])
    const link = `${appUrl(request)}/reset-password?token=${token}`
    const { sent } = await sendEmail({ to: user.email, ...resetPasswordEmail(user.name, link) })
    await audit('auth.password_reset_requested', { request, organisationId: user.organisationId, userId: user.id, meta: { emailed: sent } })
  } else {
    log.info('Password reset asked for unknown email')
  }
  return NextResponse.json({ ok: true, message: 'If an account uses that email, a reset link is on its way.' })
})
