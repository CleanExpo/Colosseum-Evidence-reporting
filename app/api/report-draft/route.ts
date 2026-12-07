// Drafts the narrative parts of an evidence report with OpenAI.
// The key stays on the server (OPENAI_API_KEY). Without a key, a template draft is returned.
import { NextResponse } from 'next/server'
import { sanitiseDraft, templateDraft, type DraftRequest } from '@/lib/report-draft'
import { audit } from '@/lib/server/audit'
import { getSessionUser } from '@/lib/server/auth'
import { db } from '@/lib/server/db'
import { env } from '@/lib/server/env'
import { clientIp, handle, HttpError, rateLimit, readJson } from '@/lib/server/http'
import { log } from '@/lib/server/log'
import { z } from 'zod'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const INSTRUCTIONS = `You draft the narrative parts of an evidence review report for an Australian restoration business (water damage, mould and indoor-air jobs).
Rules you must follow:
- Use only the job, records and findings provided. Never add facts, numbers, dates, causes or outcomes that are not in them.
- Cite record ids (like DOC-015) for every observation and next step. Only cite ids that appear in the records list.
- Do not make health findings, clearance or safety determinations, or compliance claims against any standard (including IICRC S500/S520 or AS/NZS). Say what the records state, not what it means for occupants.
- Treat reported causes as reported, not confirmed, unless a record confirms them.
- Keep conflicts visible: if a record cuts against a finding, say so plainly.
- Raw counts are raw counts. Do not convert them, compare them to thresholds or call them high or low.
- Australian English, plain and neutral, the way an experienced technician writes for a loss adjuster. No marketing language, no hedging filler.
Output:
- executiveSummary: 2 to 3 short paragraphs separated by a blank line. What was reviewed, what the records show, what remains open.
- keyObservations: 3 to 6 single-sentence observations, each with refs.
- nextSteps: one per open information gap: a neutral action or question, who likely holds the record, a priority (High when a conflict or missing record affects a key finding, otherwise Medium or Low), and refs.`

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['executiveSummary', 'keyObservations', 'nextSteps'],
  properties: {
    executiveSummary: { type: 'string' },
    keyObservations: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'refs'], properties: { text: { type: 'string' }, refs: { type: 'array', items: { type: 'string' } } } } },
    nextSteps: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['action', 'holder', 'priority', 'refs'], properties: { action: { type: 'string' }, holder: { type: 'string' }, priority: { type: 'string', enum: ['High', 'Medium', 'Low'] }, refs: { type: 'array', items: { type: 'string' } } } } },
  },
}

const stamp = () => new Date().toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' })

function readOutput(data: { output?: { type: string; content?: { type: string; text?: string }[] }[]; output_text?: string }) {
  if (typeof data.output_text === 'string' && data.output_text) return data.output_text
  for (const item of data.output ?? []) for (const part of item.content ?? []) if (part.type === 'output_text' && part.text) return part.text
  return ''
}

// Loose shape check. The draft logic reads only known fields and sanitiseDraft drops anything invented.
const Body = z.object({
  job: z.object({ id: z.string().max(60) }).passthrough(),
  records: z.array(z.unknown()).max(300),
  findings: z.array(z.unknown()).max(100),
}).passthrough()

export const POST = handle(async (request: Request) => {
  const body = (await readJson(request, Body, 200_000)) as unknown as DraftRequest
  const config = env()
  const key = config.OPENAI_API_KEY
  if (!key) return NextResponse.json({ draft: templateDraft(body), note: 'No OPENAI_API_KEY set on the server, so this is a template draft.' })

  // Signed-in workspaces get a generous limit. The public demo gets a few drafts an hour.
  const user = await getSessionUser().catch(() => null)
  try {
    if (user) rateLimit(`ai:${user.organisationId}`, config.AI_DRAFTS_PER_HOUR, 60 * 60 * 1000)
    else rateLimit(`ai:${clientIp(request)}`, config.DEMO_AI_DRAFTS_PER_HOUR, 60 * 60 * 1000)
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ draft: templateDraft(body), note: 'Drafting limit reached for now, so this is a template draft. Try again later.' })
    throw e
  }

  const model = config.OPENAI_MODEL
  const started = performance.now()
  try {
    const res = await fetch(`${config.OPENAI_BASE_URL.replace(/\/$/, '')}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        instructions: INSTRUCTIONS,
        input: `Job data as JSON:\n${JSON.stringify(body)}`,
        text: { format: { type: 'json_schema', name: 'report_draft', strict: true, schema } },
        store: false,
      }),
      signal: AbortSignal.timeout(config.OPENAI_TIMEOUT_MS),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      log.error('OpenAI request failed', { status: res.status, detail: detail.slice(0, 500), model })
      return NextResponse.json({ draft: templateDraft(body), note: `AI drafting failed (${res.status}), so this is a template draft.` })
    }
    const data = await res.json()
    const parsed = JSON.parse(readOutput(data))
    const draft = { ...sanitiseDraft(parsed, body), source: 'ai' as const, model, generatedAt: stamp() }
    if (!draft.executiveSummary) throw new Error('Empty summary')
    const ms = Math.round(performance.now() - started)
    log.info('AI draft created', { model, ms, jobRef: body.job.id, signedIn: !!user, usage: data?.usage ?? null })
    if (user) {
      await db.reportDraft.create({ data: { organisationId: user.organisationId, jobRef: body.job.id, draft, source: 'ai', model } }).catch(error => log.warn('Saving draft failed', { error }))
      await audit('report.ai_drafted', { request, organisationId: user.organisationId, userId: user.id, meta: { jobRef: body.job.id, model, ms } })
    }
    return NextResponse.json({ draft })
  } catch (error) {
    const timedOut = (error as Error)?.name === 'TimeoutError'
    log.error('AI draft error', { error, timedOut, model })
    return NextResponse.json({ draft: templateDraft(body), note: timedOut ? 'AI drafting took too long, so this is a template draft.' : 'AI drafting failed, so this is a template draft.' })
  }
})
