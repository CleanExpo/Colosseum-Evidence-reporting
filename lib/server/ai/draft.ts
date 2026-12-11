// Drafts the narrative parts of a report with the configured provider.
// Any AI failure returns the template draft with a plain-words flag. It never throws to the caller.
import { sanitiseDraft, templateDraft, type DraftRequest, type ReportDraft } from '@/lib/report-draft'
import { log } from '@/lib/server/log'
import { createAnthropicProvider } from './anthropic'
import { createOpenAiProvider } from './openai'
import { AiFailure, DRAFT_INSTRUCTIONS, DraftOutputSchema, type DraftProvider, type DraftUsage } from './provider'

export const AI_UNAVAILABLE_NOTE = 'AI drafting is unavailable right now, so this is the template draft.'

export type AiConfig = {
  AI_PROVIDER: 'anthropic' | 'openai'
  ANTHROPIC_API_KEY?: string
  ANTHROPIC_TIMEOUT_MS: number
  OPENAI_API_KEY?: string
  OPENAI_MODEL: string
  OPENAI_BASE_URL: string
  OPENAI_TIMEOUT_MS: number
}

export type DraftOutcome =
  | { ok: true; draft: ReportDraft; model: string; usage: DraftUsage | null; ms: number }
  | { ok: false; draft: ReportDraft; note: string; aiUnavailable: true; reason: AiFailure['code'] }

export const aiConfigured = (config: Pick<AiConfig, 'AI_PROVIDER' | 'ANTHROPIC_API_KEY' | 'OPENAI_API_KEY'>) =>
  Boolean(config.AI_PROVIDER === 'openai' ? config.OPENAI_API_KEY : config.ANTHROPIC_API_KEY)

// The key is read from config at call time. A missing key means no provider is built and nothing goes over the network.
export function selectProvider(config: AiConfig, fetchImpl?: typeof fetch): DraftProvider | null {
  if (config.AI_PROVIDER === 'openai') {
    return config.OPENAI_API_KEY ? createOpenAiProvider({ apiKey: config.OPENAI_API_KEY, model: config.OPENAI_MODEL, baseUrl: config.OPENAI_BASE_URL, timeoutMs: config.OPENAI_TIMEOUT_MS, fetch: fetchImpl }) : null
  }
  return config.ANTHROPIC_API_KEY ? createAnthropicProvider({ apiKey: config.ANTHROPIC_API_KEY, timeoutMs: config.ANTHROPIC_TIMEOUT_MS, fetch: fetchImpl }) : null
}

const stamp = () => new Date().toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' })

// Any token shaped like an identifier: letters, a hyphen, then letters, digits, dots or hyphens, with at least one
// digit (DOC-015, F-01, CL-2025-041, REC-9, DOC-999A, DOC-001.1). Plain hyphenated words ("re-entry") have no digit.
const ID_SHAPE = /\b[A-Za-z]{1,12}-[A-Za-z0-9][A-Za-z0-9.-]*/g

// Allow-list: returns every identifier-shaped token in the draft's prose that is not an id the request holds (the
// job, a record or a finding). The refs lists are already filtered by sanitiseDraft; this covers the prose, so an AI
// draft can never point the reader at a record, finding or job that is not in the request, whatever shape the id has.
// It fails closed: a token like "COVID-19" also sends the user to the template draft.
export function unknownIdentifiers(draft: Pick<ReportDraft, 'executiveSummary' | 'keyObservations' | 'nextSteps'>, body: DraftRequest): string[] {
  const held = new Set([body.job.id, ...body.records.map(r => r.id), ...body.findings.map(f => f.id)].map(id => id.trim().toUpperCase()))
  const prose = [draft.executiveSummary, ...draft.keyObservations.map(o => o.text), ...draft.nextSteps.flatMap(s => [s.action, s.holder])].join('\n')
  const named = (prose.match(ID_SHAPE) ?? []).map(t => t.replace(/[.-]+$/, '').toUpperCase()).filter(t => /\d/.test(t))
  return Array.from(new Set(named.filter(id => !held.has(id))))
}

export async function draftReport(body: DraftRequest, config: AiConfig, fetchImpl?: typeof fetch): Promise<DraftOutcome> {
  const fallback = (reason: AiFailure['code']): DraftOutcome => ({ ok: false, draft: templateDraft(body), note: AI_UNAVAILABLE_NOTE, aiUnavailable: true, reason })
  const provider = selectProvider(config, fetchImpl)
  if (!provider) return fallback('no_key')
  const started = performance.now()
  try {
    const { output, usage } = await provider.generate({ instructions: DRAFT_INSTRUCTIONS, jobJson: JSON.stringify(body) })
    const parsed = DraftOutputSchema.safeParse(output)
    if (!parsed.success) throw new AiFailure('invalid_output')
    const draft: ReportDraft = { ...sanitiseDraft(parsed.data, body), source: 'ai', model: provider.model, generatedAt: stamp() }
    if (unknownIdentifiers(draft, body).length) throw new AiFailure('invalid_output')
    return { ok: true, draft, model: provider.model, usage, ms: Math.round(performance.now() - started) }
  } catch (error) {
    const failure = error instanceof AiFailure ? error : new AiFailure('invalid_output')
    // Codes and status only. The vendor's message is never logged.
    log.error('AI draft failed, using template', { provider: provider.name, model: provider.model, reason: failure.code, status: failure.status ?? null })
    return fallback(failure.code)
  }
}
