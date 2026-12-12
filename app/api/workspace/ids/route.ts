// Issues new job, record and finding numbers (UNI-3904). The browser calls this before it creates an item.
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { assertSameOrigin, handle, readJson, requireUser } from '@/lib/server/http'
import { issueIds } from '@/lib/server/issue-ids'

export const runtime = 'nodejs'

const Body = z.object({ kind: z.enum(['job', 'record', 'finding']), count: z.number().int().min(1).max(100) })

export const POST = handle(async (request: Request) => {
  assertSameOrigin(request)
  const user = await requireUser()
  const { kind, count } = await readJson(request, Body)
  return NextResponse.json({ ids: await issueIds(user.organisationId, kind, count) })
})
