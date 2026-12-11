// Drafts the narrative parts of an evidence report with the configured AI provider (Claude by default).
// The key stays on the server. If AI is unavailable for any reason, the template draft is returned with a plain-words note.
import { NextResponse } from 'next/server'
import { templateDraft } from '@/lib/report-draft'
import { AI_UNAVAILABLE_NOTE, aiConfigured, draftReport } from '@/lib/server/ai/draft'
import { DraftRequestSchema } from '@/lib/server/ai/request'
import { audit } from '@/lib/server/audit'
import { getSessionUser } from '@/lib/server/auth'
import { db } from '@/lib/server/db'
import { env } from '@/lib/server/env'
import { clientIp, handle, HttpError, rateLimit, readJson } from '@/lib/server/http'
import { log } from '@/lib/server/log'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = handle(async (request: Request) => {
  // Full shape check (lib/server/ai/request.ts): a sparse or malformed body gets a 422 before any drafting.
  const body = await readJson(request, DraftRequestSchema, 200_000)
  const config = env()
  if (!aiConfigured(config)) return NextResponse.json({ draft: templateDraft(body), note: AI_UNAVAILABLE_NOTE, aiUnavailable: true })

  // Signed-in workspaces get a generous limit. The public demo gets a few drafts an hour.
  const user = await getSessionUser().catch(() => null)
  try {
    if (user) rateLimit(`ai:${user.organisationId}`, config.AI_DRAFTS_PER_HOUR, 60 * 60 * 1000)
    else rateLimit(`ai:${clientIp(request)}`, config.DEMO_AI_DRAFTS_PER_HOUR, 60 * 60 * 1000)
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ draft: templateDraft(body), note: 'Drafting limit reached for now, so this is a template draft. Try again later.', aiUnavailable: true })
    throw e
  }

  const result = await draftReport(body, config)
  if (!result.ok) return NextResponse.json({ draft: result.draft, note: result.note, aiUnavailable: true })

  const { draft, model, ms, usage } = result
  log.info('AI draft created', { provider: config.AI_PROVIDER, model, ms, jobRef: body.job.id, signedIn: !!user, usage })
  if (user) {
    await db.reportDraft.create({ data: { organisationId: user.organisationId, jobRef: body.job.id, draft, source: 'ai', model } }).catch(error => log.warn('Saving draft failed', { error }))
    await audit('report.ai_drafted', { request, organisationId: user.organisationId, userId: user.id, meta: { jobRef: body.job.id, model, ms } })
  }
  return NextResponse.json({ draft })
})
