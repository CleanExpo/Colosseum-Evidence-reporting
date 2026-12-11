// OpenAI adapter. Explicit opt-in only (AI_PROVIDER=openai). It is not the default.
import { AiFailure, DRAFT_SCHEMA, type DraftProvider } from './provider'

type Options = { apiKey: string; model: string; baseUrl: string; timeoutMs: number; fetch?: typeof fetch }

function readOutput(data: { output?: { type: string; content?: { type: string; text?: string }[] }[]; output_text?: string }) {
  if (typeof data.output_text === 'string' && data.output_text) return data.output_text
  for (const item of data.output ?? []) for (const part of item.content ?? []) if (part.type === 'output_text' && part.text) return part.text
  return ''
}

export function createOpenAiProvider({ apiKey, model, baseUrl, timeoutMs, fetch: fetchImpl = fetch }: Options): DraftProvider {
  return {
    name: 'openai',
    model,
    async generate({ instructions, jobJson }) {
      let res: Response
      try {
        res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/responses`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ model, instructions, input: `Job data as JSON:\n${jobJson}`, text: { format: { type: 'json_schema', name: 'report_draft', strict: true, schema: DRAFT_SCHEMA } }, store: false }),
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        throw new AiFailure((error as Error)?.name === 'TimeoutError' ? 'timeout' : 'network')
      }
      if (!res.ok) throw new AiFailure(res.status === 401 || res.status === 403 ? 'auth' : res.status === 429 ? 'rate_limit' : res.status === 402 ? 'credit' : 'http_error', res.status)
      try {
        const data = await res.json()
        const output = JSON.parse(readOutput(data))
        if (!output || typeof output !== 'object' || Array.isArray(output)) throw new Error('shape')
        const usage = data?.usage ? { inputTokens: Number(data.usage.input_tokens ?? 0), outputTokens: Number(data.usage.output_tokens ?? 0) } : null
        return { output, usage }
      } catch {
        throw new AiFailure('invalid_output')
      }
    },
  }
}
