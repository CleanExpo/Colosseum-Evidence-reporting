import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { audit } from '@/lib/server/audit'
import { checkPassword, endSession, hashPassword, passwordProblem, startSession } from '@/lib/server/auth'
import { assertSameOrigin, clientIp, handle, HttpError, rateLimit, readJson, requireUser } from '@/lib/server/http'
import { log } from '@/lib/server/log'

export const runtime = 'nodejs'

const Profile = z.object({
  organization: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(80),
  role: z.string().trim().max(80),
  state: z.string().trim().max(3).optional(),
})
const Password = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(8).max(200) })
const Delete = z.object({ password: z.string().min(1).max(200), confirm: z.literal('DELETE') })

// PATCH: update the profile shown on reports.
export const PATCH = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  const body = await readJson(request, Profile)
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { name: body.name, jobTitle: body.role } }),
    db.organisation.update({ where: { id: user.organisationId }, data: { name: body.organization, ...(body.state ? { state: body.state } : {}) } }),
  ])
  await audit('account.profile_updated', { request, organisationId: user.organisationId, userId: user.id, meta: { fields: Object.keys(body) } })
  return NextResponse.json({ ok: true })
})

// POST: change password. Signs out every other device and keeps this one signed in.
export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  rateLimit(`pw:${user.id}:${clientIp(request)}`, 8, 15 * 60 * 1000)
  const body = await readJson(request, Password)
  const full = await db.user.findUniqueOrThrow({ where: { id: user.id } })
  if (!(await checkPassword(body.currentPassword, full.passwordHash))) throw new HttpError(403, 'Current password is wrong', 'wrong_password')
  if (body.currentPassword === body.newPassword) throw new HttpError(422, 'Pick a password you haven’t used here before', 'same_password')
  const problem = passwordProblem(body.newPassword, { email: full.email, name: full.name })
  if (problem) throw new HttpError(422, problem, 'weak_password')
  const updated = await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.newPassword), tokenVersion: { increment: 1 } } })
  await startSession(updated)
  await audit('account.password_changed', { request, organisationId: user.organisationId, userId: user.id })
  return NextResponse.json({ ok: true })
})

// DELETE: close the account. The sole owner takes the whole workspace (jobs, files, reports) with them.
export const DELETE = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  rateLimit(`del:${user.id}`, 5, 15 * 60 * 1000)
  const body = await readJson(request, Delete)
  const full = await db.user.findUniqueOrThrow({ where: { id: user.id } })
  if (!(await checkPassword(body.password, full.passwordHash))) throw new HttpError(403, 'Password is wrong', 'wrong_password')

  const others = await db.user.count({ where: { organisationId: user.organisationId, id: { not: user.id } } })
  const otherOwners = await db.user.count({ where: { organisationId: user.organisationId, id: { not: user.id }, role: 'OWNER' } })
  if (user.role === 'OWNER' && others > 0 && otherOwners === 0) throw new HttpError(409, 'Hand ownership to someone else before closing your account', 'last_owner')

  if (others === 0) await db.organisation.delete({ where: { id: user.organisationId } })
  else await db.user.delete({ where: { id: user.id } })
  // Logged without an org link when the org itself is gone, so the trail survives.
  await audit('account.deleted', { request, organisationId: others === 0 ? null : user.organisationId, meta: { email: full.email, workspaceDeleted: others === 0 } })
  log.info('Account deleted', { userId: user.id, workspaceDeleted: others === 0 })
  await endSession()
  return NextResponse.json({ ok: true })
})
