// Drafts the narrative parts of a report with the configured provider.
// Any AI failure returns the template draft with a plain-words flag. It never throws to the caller.
import { sanitiseDraft, templateDraft, type DraftRequest, type ReportDraft } from '@/lib/report-draft'
import { log } from '@/lib/server/log'
import { idLikeTokens } from '@/lib/ids'
import { bannedInGeneratedText } from '@/lib/wording-guard.mjs'
import { createAnthropicProvider } from './anthropic'
import { createOpenAiProvider } from './openai'
import { AiFailure, DRAFT_INSTRUCTIONS, DraftOutputSchema, type DraftProvider, type DraftUsage } from './provider'

export const AI_UNAVAILABLE_NOTE = 'AI drafting is unavailable right now, so this is the template draft.'
export const AI_WORDING_NOTE = 'The AI draft used wording a neutral evidence report cannot use, so this is the template draft.'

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
  | { ok: false; draft: ReportDraft; note: string; aiUnavailable: true; reason: AiFailure['code'] | 'banned_wording' }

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

// Allow-list: returns every id-like token (lib/ids.ts idLikeTokens) in the draft's prose that is not an id the request holds (the
// job, a record or a finding). The refs lists are already filtered by sanitiseDraft; this covers the prose, so an AI
// draft can never point the reader at a record, finding or job that is not in the request, whatever shape the id has.
// It fails closed: a token like "COVID-19" also sends the user to the template draft.
export function unknownIdentifiers(draft: Pick<ReportDraft, 'executiveSummary' | 'keyObservations' | 'nextSteps'>, body: DraftRequest): string[] {
  const held = new Set([body.job.id, ...body.records.map(r => r.id), ...body.findings.map(f => f.id)].map(id => id.trim().toUpperCase()))
  const prose = [draft.executiveSummary, ...draft.keyObservations.map(o => o.text), ...draft.nextSteps.flatMap(s => [s.action, s.holder])].join('\n')
  return idLikeTokens(prose).filter(id => !held.has(id))
}

// The AI prose must follow the neutral-report wording rules (UNI-3900, PM-39), with the same banned phrases as the
// copy scan (lib/wording-guard.mjs) but no exceptions: any banned phrase anywhere in any prose field is a hit.
// draftReport checks the FULL provider answer before sanitiseDraft trims it, and the trimmed draft again, so a banned
// item past a length or count limit is never cut off quietly while the rest is kept as AI. Any hit sends the user to
// the whole template draft.
type DraftProse = { executiveSummary: string; keyObservations: { text: string }[]; nextSteps: { action: string; holder: string }[] }
export function bannedWordingIn(draft: DraftProse): string[] {
  return bannedInGeneratedText([draft.executiveSummary, ...draft.keyObservations.map(o => o.text), ...draft.nextSteps.flatMap(s => [s.action, s.holder])])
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
    if (bannedWordingIn(parsed.data).length || bannedWordingIn(draft).length) {
      log.warn('AI draft used banned wording, using template', { provider: provider.name, model: provider.model })
      return { ok: false, draft: templateDraft(body), note: AI_WORDING_NOTE, aiUnavailable: true, reason: 'banned_wording' }
    }
    return { ok: true, draft, model: provider.model, usage, ms: Math.round(performance.now() - started) }
  } catch (error) {
    const failure = error instanceof AiFailure ? error : new AiFailure('invalid_output')
    // Codes and status only. The vendor's message is never logged.
    log.error('AI draft failed, using template', { provider: provider.name, model: provider.model, reason: failure.code, status: failure.status ?? null })
    return fallback(failure.code)
  }
}
