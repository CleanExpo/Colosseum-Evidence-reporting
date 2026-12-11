// Drafts the narrative parts of a report with the configured provider.
// Any AI failure returns the template draft with a plain-words flag. It never throws to the caller.
import { sanitiseDraft, templateDraft, type DraftRequest, type ReportDraft } from '@/lib/report-draft'
import { log } from '@/lib/server/log'
import { createAnthropicProvider } from './anthropic'
import { createOpenAiProvider } from './openai'
import { AiFailure, DRAFT_INSTRUCTIONS, type DraftProvider, type DraftUsage } from './provider'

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

// Record ids in this app are DOC-<number> (the app finds references with /DOC-\d+/). Returns every DOC id that the
// draft's text names but the request does not hold. The refs lists are already filtered by sanitiseDraft; this covers
// the prose, so an AI draft can never point the reader at a record that is not in the job.
export function inventedRecordIds(draft: Pick<ReportDraft, 'executiveSummary' | 'keyObservations' | 'nextSteps'>, body: DraftRequest): string[] {
  const known = new Set(body.records.map(r => r.id.toUpperCase()))
  const prose = [draft.executiveSummary, ...draft.keyObservations.map(o => o.text), ...draft.nextSteps.flatMap(s => [s.action, s.holder])].join('\n')
  const named = (prose.match(/\bDOC-\d+\b/gi) ?? []).map(id => id.toUpperCase())
  return Array.from(new Set(named.filter(id => !known.has(id))))
}

export async function draftReport(body: DraftRequest, config: AiConfig, fetchImpl?: typeof fetch): Promise<DraftOutcome> {
  const fallback = (reason: AiFailure['code']): DraftOutcome => ({ ok: false, draft: templateDraft(body), note: AI_UNAVAILABLE_NOTE, aiUnavailable: true, reason })
  const provider = selectProvider(config, fetchImpl)
  if (!provider) return fallback('no_key')
  const started = performance.now()
  try {
    const { output, usage } = await provider.generate({ instructions: DRAFT_INSTRUCTIONS, jobJson: JSON.stringify(body) })
    const draft: ReportDraft = { ...sanitiseDraft(output as Parameters<typeof sanitiseDraft>[0], body), source: 'ai', model: provider.model, generatedAt: stamp() }
    if (!draft.executiveSummary) throw new AiFailure('invalid_output')
    if (inventedRecordIds(draft, body).length) throw new AiFailure('invalid_output')
    return { ok: true, draft, model: provider.model, usage, ms: Math.round(performance.now() - started) }
  } catch (error) {
    const failure = error instanceof AiFailure ? error : new AiFailure('invalid_output')
    // Codes and status only. The vendor's message is never logged.
    log.error('AI draft failed, using template', { provider: provider.name, model: provider.model, reason: failure.code, status: failure.status ?? null })
    return fallback(failure.code)
  }
}
