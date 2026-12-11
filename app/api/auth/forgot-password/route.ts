// Starts a password reset. Always answers the same way, so it can't be used to find out who has an account.
import { createHash, randomBytes } from 'node:crypto'
import { after, NextResponse } from 'next/server'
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
    // Runs after the answer is sent (Next.js after()), so a known address answers as fast as an unknown one even
    // when the mail server is slow. A failure here is logged; the person can ask again.
    const base = appUrl(request)
    after(async () => {
      try {
        const token = randomBytes(32).toString('base64url')
        await db.$transaction([
          db.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
          db.passwordResetToken.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + RESET_TTL_MS) } }),
        ])
        const { sent } = await sendEmail({ to: user.email, ...resetPasswordEmail(user.name, `${base}/reset-password?token=${token}`) })
        await audit('auth.password_reset_requested', { request, organisationId: user.organisationId, userId: user.id, meta: { emailed: sent } })
      } catch (e) {
        log.error('Password reset follow-up failed', { detail: e instanceof Error ? e.name : 'unknown error' })
      }
    })
  } else {
    log.info('Password reset asked for unknown email')
  }
  return NextResponse.json({ ok: true, message: 'If an account uses that email, a reset link is on its way.' })
})
