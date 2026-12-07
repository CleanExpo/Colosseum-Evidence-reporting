// Finishes a password reset: checks the one-time token, sets the new password, signs out every
// other session and signs this browser in.
import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { audit } from '@/lib/server/audit'
import { hashPassword, passwordProblem, startSession } from '@/lib/server/auth'
import { db } from '@/lib/server/db'
import { assertSameOrigin, clientIp, handle, HttpError, rateLimit, readJson } from '@/lib/server/http'

export const runtime = 'nodejs'

const Body = z.object({ token: z.string().min(20).max(200), password: z.string().min(8, 'Use at least 8 characters').max(200) })
const hash = (t: string) => createHash('sha256').update(t).digest('hex')

async function findValid(token: string) {
  const row = await db.passwordResetToken.findUnique({ where: { tokenHash: hash(token) }, include: { user: { select: { id: true, email: true, name: true, organisationId: true } } } })
  if (!row || row.usedAt || row.expiresAt < new Date()) return null
  return row
}

// GET ?token=... lets the reset page say up front whether the link still works.
export const GET = handle(async (request: Request) => {
  rateLimit(`reset-check:${clientIp(request)}`, 30, 15 * 60 * 1000)
  const token = new URL(request.url).searchParams.get('token') ?? ''
  const row = token.length >= 20 ? await findValid(token) : null
  if (!row) throw new HttpError(410, 'This reset link has expired or was already used. Ask for a new one.', 'reset_link_invalid')
  const [local, domain] = row.user.email.split('@')
  return NextResponse.json({ ok: true, email: `${local.slice(0, 2)}${'•'.repeat(Math.max(1, local.length - 2))}@${domain}` })
})

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  rateLimit(`reset:${clientIp(request)}`, 10, 15 * 60 * 1000)
  const body = await readJson(request, Body)
  const row = await findValid(body.token)
  if (!row) throw new HttpError(410, 'This reset link has expired or was already used. Ask for a new one.', 'reset_link_invalid')
  const problem = passwordProblem(body.password, { email: row.user.email, name: row.user.name })
  if (problem) throw new HttpError(422, problem, 'weak_password', undefined, { password: problem })

  const passwordHash = await hashPassword(body.password)
  const user = await db.$transaction(async tx => {
    const claimed = await tx.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })
    if (claimed.count === 0) throw new HttpError(410, 'This reset link was already used. Ask for a new one.', 'reset_link_invalid')
    await tx.passwordResetToken.deleteMany({ where: { userId: row.userId, id: { not: row.id } } })
    return tx.user.update({ where: { id: row.userId }, data: { passwordHash, tokenVersion: { increment: 1 }, lastLoginAt: new Date() } })
  })
  await startSession(user)
  await audit('auth.password_reset', { request, organisationId: user.organisationId, userId: user.id })
  return NextResponse.json({ ok: true, user: { id: user.id, email: user.email, name: user.name } })
})
