import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/server/auth'
import { handle } from '@/lib/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = handle(async () => {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ user: null }, { status: 401 })
  return NextResponse.json({ user: { id: user.id, email: user.email, name: user.name, jobTitle: user.jobTitle, role: user.role } })
})
