// One small interface between the report-draft route and whichever AI provider is configured.
// The route never imports a vendor SDK. Adapters live beside this file.
import { z } from 'zod'

export const DRAFT_INSTRUCTIONS = `You draft the narrative parts of an evidence review report for an Australian restoration business (water damage, mould and indoor-air jobs).
The draft is never a final report and never a health, clearance or compliance finding. A named human reviewer reads, edits and signs it.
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

export const DRAFT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['executiveSummary', 'keyObservations', 'nextSteps'],
  properties: {
    executiveSummary: { type: 'string' },
    keyObservations: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'refs'], properties: { text: { type: 'string' }, refs: { type: 'array', items: { type: 'string' } } } } },
    nextSteps: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['action', 'holder', 'priority', 'refs'], properties: { action: { type: 'string' }, holder: { type: 'string' }, priority: { type: 'string', enum: ['High', 'Medium', 'Low'] }, refs: { type: 'array', items: { type: 'string' } } } } },
  },
} as const

// The one owner of what an AI answer must look like on our side. Every provider's output is parsed with it before
// use: a wrong type, a missing list, an empty summary or an extra field is invalid output, so the user gets the
// template draft. DRAFT_SCHEMA above is what the provider is asked for; a unit test keeps the two in step.
const filled = z.string().trim().min(1)
const refList = z.array(z.string())
export const DraftOutputSchema = z.strictObject({
  executiveSummary: filled,
  keyObservations: z.array(z.strictObject({ text: filled, refs: refList })).min(1),
  nextSteps: z.array(z.strictObject({ action: filled, holder: z.string(), priority: z.enum(['High', 'Medium', 'Low']), refs: refList })),
})

// Why an AI call failed. Only these codes are ever logged or shown, never the vendor's raw message.
export type AiFailureCode = 'no_key' | 'auth' | 'rate_limit' | 'credit' | 'network' | 'timeout' | 'refusal' | 'max_tokens' | 'invalid_output' | 'http_error'

export class AiFailure extends Error {
  constructor(public code: AiFailureCode, public status?: number) {
    super(`AI drafting failed: ${code}${status ? ` (${status})` : ''}`)
    this.name = 'AiFailure'
  }
}

export type DraftUsage = { inputTokens: number; outputTokens: number }

export interface DraftProvider {
  readonly name: 'anthropic' | 'openai'
  readonly model: string
  // Resolves with the model's parsed JSON and token usage, or throws AiFailure. Never throws anything else.
  generate(input: { instructions: string; jobJson: string }): Promise<{ output: unknown; usage: DraftUsage | null }>
}
