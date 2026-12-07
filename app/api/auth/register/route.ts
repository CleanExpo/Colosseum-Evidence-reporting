import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/server/db'
import { audit } from '@/lib/server/audit'
import { hashPassword, passwordProblem, startSession } from '@/lib/server/auth'
import { assertSameOrigin, clientIp, handle, HttpError, rateLimit, readJson } from '@/lib/server/http'
import { log } from '@/lib/server/log'
import { seedSample } from '@/lib/server/workspace'

export const runtime = 'nodejs'

const Body = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.email('Enter a valid email').max(160).transform(e => e.toLowerCase().trim()),
  password: z.string().min(8, 'Use at least 8 characters').max(200),
  organisation: z.string().trim().min(2, 'Enter your business name').max(120),
  jobTitle: z.string().trim().max(80).optional().default(''),
  state: z.enum(['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']).optional(),
})

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  rateLimit(`register:${clientIp(request)}`, 10, 60 * 60 * 1000)
  const body = await readJson(request, Body)
  const weak = passwordProblem(body.password, { email: body.email, name: body.name })
  if (weak) throw new HttpError(422, weak, 'weak_password')
  const exists = await db.user.findUnique({ where: { email: body.email }, select: { id: true } })
  if (exists) throw new HttpError(409, 'An account with that email already exists. Sign in instead.', 'email_taken')
  const passwordHash = await hashPassword(body.password)
  const user = await db.$transaction(async tx => {
    const org = await tx.organisation.create({ data: { name: body.organisation, state: body.state } })
    const created = await tx.user.create({ data: { email: body.email, passwordHash, name: body.name, jobTitle: body.jobTitle, organisationId: org.id, lastLoginAt: new Date() } })
    await seedSample(tx, org.id)
    return created
  })
  await startSession(user)
  await audit('auth.register', { request, organisationId: user.organisationId, userId: user.id })
  log.info('New workspace registered', { organisationId: user.organisationId })
  return NextResponse.json({ ok: true, user: { id: user.id, email: user.email, name: user.name } }, { status: 201 })
})
