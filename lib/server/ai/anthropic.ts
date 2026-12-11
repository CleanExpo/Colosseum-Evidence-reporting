// Anthropic Messages adapter (official SDK). Model: claude-opus-5-5.
// Not sent, because this model returns 400 for them: temperature, top_p, top_k, thinking budgets, thinking disabled.
import Anthropic from '@anthropic-ai/sdk'
import { AiFailure, DRAFT_SCHEMA, type DraftProvider } from './provider'

export const ANTHROPIC_MODEL = 'claude-opus-5-5'

type Options = { apiKey: string; timeoutMs?: number; fetch?: typeof fetch }

function classify(error: unknown): AiFailure {
  if (error instanceof AiFailure) return error
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new AiFailure('timeout')
  if (error instanceof Anthropic.APIConnectionError) return new AiFailure('network')
  if (error instanceof Anthropic.APIError) {
    const status = error.status
    const type = String((error.error as { error?: { type?: unknown } } | undefined)?.error?.type ?? '')
    if (status === 402 || type === 'billing_error' || /credit balance|insufficient (credit|fund)|billing/i.test(error.message)) return new AiFailure('credit', status)
    if (status === 401 || status === 403) return new AiFailure('auth', status)
    if (status === 429) return new AiFailure('rate_limit', status)
    return new AiFailure('http_error', status)
  }
  return new AiFailure('network')
}

export function createAnthropicProvider({ apiKey, timeoutMs = 60_000, fetch: fetchImpl }: Options): DraftProvider {
  return {
    name: 'anthropic',
    model: ANTHROPIC_MODEL,
    async generate({ instructions, jobJson }) {
      try {
        // maxRetries 0: a failed call goes straight to the template draft instead of spending more credits on retries.
        const client = new Anthropic({ apiKey, maxRetries: 0, timeout: timeoutMs, ...(fetchImpl ? { fetch: fetchImpl } : {}) })
        const response = await client.messages.create({
          model: ANTHROPIC_MODEL,
          max_tokens: 16000,
          system: instructions,
          messages: [{ role: 'user', content: `Job data as JSON:\n${jobJson}` }],
          output_config: { effort: 'medium', format: { type: 'json_schema', schema: DRAFT_SCHEMA as unknown as Record<string, unknown> } },
        })
        if (response.stop_reason === 'refusal') throw new AiFailure('refusal')
        if (response.stop_reason === 'max_tokens') throw new AiFailure('max_tokens')
        const text = response.content.find(block => block.type === 'text')
        if (!text || text.type !== 'text' || !text.text) throw new AiFailure('invalid_output')
        let output: unknown
        try { output = JSON.parse(text.text) } catch { throw new AiFailure('invalid_output') }
        if (!output || typeof output !== 'object' || Array.isArray(output)) throw new AiFailure('invalid_output')
        const usage = response.usage ? { inputTokens: response.usage.input_tokens ?? 0, outputTokens: response.usage.output_tokens ?? 0 } : null
        return { output, usage }
      } catch (error) {
        throw classify(error)
      }
    },
  }
}
