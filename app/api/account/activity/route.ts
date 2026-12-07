// Recent account and billing activity for the workspace, newest first.
import { NextResponse } from 'next/server'
import { db } from '@/lib/server/db'
import { handle, requireUser } from '@/lib/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = handle(async (request: Request) => {
  const user = await requireUser()
  const take = Math.min(100, Math.max(1, Number(new URL(request.url).searchParams.get('limit')) || 50))
  const events = await db.auditEvent.findMany({
    where: { organisationId: user.organisationId },
    orderBy: { createdAt: 'desc' },
    take,
    select: { id: true, action: true, createdAt: true, ip: true, meta: true, user: { select: { name: true, email: true } } },
  })
  return NextResponse.json({ events })
})
