// Unit tests for the Claude drafting adapter. No live network: every call goes through a fake fetch
// that replays a recorded fixture (tests/fixtures/anthropic/*.json, fictional content only).
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { draftReport, selectProvider, AI_UNAVAILABLE_NOTE } from '../../lib/server/ai/draft.ts'
import { ANTHROPIC_MODEL } from '../../lib/server/ai/anthropic.ts'

const KEY = 'test-key-not-real-0001'
const fixture = name => JSON.parse(readFileSync(new URL(`../fixtures/anthropic/${name}.json`, import.meta.url), 'utf8'))

const config = (over = {}) => ({
  AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: KEY, ANTHROPIC_TIMEOUT_MS: 10_000,
  OPENAI_API_KEY: undefined, OPENAI_MODEL: 'unused', OPENAI_BASE_URL: 'https://unused.invalid/v1', OPENAI_TIMEOUT_MS: 10_000, ...over,
})

const request = {
  job: { id: 'CL-2026-001', name: 'Example Street kitchen', address: '1 Example Street', client: 'Fictional Client', incidentDate: '01 Jan 2026', description: 'Fictional job.' },
  records: [
    { id: 'DOC-001', name: 'Moisture log', type: 'Moisture log', date: '02 Jan 2026', status: 'Received', excerpt: 'Raw readings.' },
    { id: 'DOC-002', name: 'Contractor note', type: 'Note', date: '03 Jan 2026', status: 'Received', excerpt: 'Reported burst pipe.' },
  ],
  findings: [],
}

// Fake fetch that replays a fixture and records what the SDK sent.
function fakeFetch(name) {
  const { status, body } = fixture(name)
  const calls = []
  const fn = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }) }
  fn.calls = calls
  return fn
}

let lines
const real = {}
beforeEach(() => {
  lines = []
  for (const m of ['log', 'info', 'warn', 'error']) { real[m] = console[m]; console[m] = (...a) => lines.push(a.map(String).join(' ')) }
})
afterEach(() => { for (const m of ['log', 'info', 'warn', 'error']) console[m] = real[m] })

const assertFallback = (out, reason) => {
  assert.equal(out.ok, false)
  assert.equal(out.reason, reason)
  assert.equal(out.aiUnavailable, true)
  assert.equal(out.note, AI_UNAVAILABLE_NOTE)
  assert.equal(out.note, 'AI drafting is unavailable right now, so this is the template draft.')
  assert.equal(out.draft.source, 'template')
  assert.ok(out.draft.executiveSummary.length > 0)
}
const assertNoKeyAnywhere = (out) => {
  assert.ok(!lines.join('\n').includes(KEY), 'key leaked into a log line')
  assert.ok(!JSON.stringify(out).includes(KEY), 'key leaked into the result')
}

// A fake fetch that answers with a success response carrying the given draft object.
function fakeDraft(draft) {
  const body = structuredClone(fixture('success').body)
  body.content[0].text = JSON.stringify(draft)
  const calls = []
  const fn = async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }) }
  fn.calls = calls
  return fn
}
const okDraft = { executiveSummary: 'Two records were reviewed (DOC-001, DOC-002).', keyObservations: [{ text: 'Raw readings only (DOC-001).', refs: ['DOC-001'] }], nextSteps: [{ action: 'Ask for the invoice.', holder: 'Owner', priority: 'Low', refs: ['DOC-002'] }] }

for (const [where, draft] of [
  ['executive summary', { ...okDraft, executiveSummary: 'DOC-999 proves the cause.' }],
  ['an observation', { ...okDraft, keyObservations: [{ text: 'See DOC-999.', refs: ['DOC-001'] }] }],
  ['a next step action', { ...okDraft, nextSteps: [{ ...okDraft.nextSteps[0], action: 'Check DOC-999.' }] }],
  ['a next step holder', { ...okDraft, nextSteps: [{ ...okDraft.nextSteps[0], holder: 'Whoever sent doc-999' }] }],
]) {
  test(`a record id that is not in the request, named in ${where}, returns the template draft`, async () => {
    const out = await draftReport(request, config(), fakeDraft(draft))
    assertFallback(out, 'invalid_output')
    assert.ok(!JSON.stringify(out.draft).includes('999'), 'the invented id must not reach the draft')
  })
}

test('a draft that names only record ids from the request is kept', async () => {
  const out = await draftReport(request, config(), fakeDraft(okDraft))
  assert.equal(out.ok, true)
  assert.equal(out.draft.source, 'ai')
})

test('success: parses into the report draft shape, drops unknown refs, reports usage', async () => {
  const f = fakeFetch('success')
  const out = await draftReport(request, config(), f)
  assert.equal(out.ok, true)
  assert.equal(out.model, 'claude-opus-5-5')
  assert.equal(out.draft.source, 'ai')
  assert.match(out.draft.executiveSummary, /Example Street/)
  assert.equal(out.draft.keyObservations.length, 2)
  assert.deepEqual(out.draft.keyObservations[1].refs, ['DOC-002'], 'DOC-999 is not in the job so it must be dropped')
  assert.equal(out.draft.nextSteps[0].priority, 'Medium')
  assert.deepEqual(out.usage, { inputTokens: 4200, outputTokens: 1800 })
  assertNoKeyAnywhere(out)
})

test('request shape: Opus 5.5 rules (no sampling params, no thinking config), effort and JSON schema set', async () => {
  const f = fakeFetch('success')
  await draftReport(request, config(), f)
  assert.equal(f.calls.length, 1)
  assert.match(f.calls[0].url, /\/v1\/messages$/)
  const sent = JSON.parse(f.calls[0].init.body)
  assert.equal(sent.model, ANTHROPIC_MODEL)
  assert.equal(sent.model, 'claude-opus-5-5')
  for (const banned of ['temperature', 'top_p', 'top_k', 'thinking', 'budget_tokens']) assert.ok(!(banned in sent), `${banned} must not be sent`)
  assert.equal(sent.output_config.effort, 'medium')
  assert.equal(sent.output_config.format.type, 'json_schema')
  assert.ok(sent.output_config.format.schema.properties.executiveSummary)
  assert.match(sent.system, /never a final report and never a health, clearance or compliance finding/)
  const headers = new Headers(f.calls[0].init.headers)
  // The SDK (1.20) sends an explicit apiKey as its only credential. Nothing else (OAuth token, env token) may be added.
  assert.equal(headers.get('authorization'), `Bearer ${KEY}`)
  assert.ok(![...headers.keys()].some(k => /oauth|auth-token/i.test(k)), 'no OAuth path')
})

test('refusal falls back to the template draft', async () => {
  const out = await draftReport(request, config(), fakeFetch('refusal'))
  assertFallback(out, 'refusal'); assertNoKeyAnywhere(out)
})

test('max_tokens falls back to the template draft', async () => {
  const out = await draftReport(request, config(), fakeFetch('max-tokens'))
  assertFallback(out, 'max_tokens'); assertNoKeyAnywhere(out)
})

test('429 rate limit falls back and makes exactly one call', async () => {
  const f = fakeFetch('rate-limit-429')
  const out = await draftReport(request, config(), f)
  assertFallback(out, 'rate_limit'); assertNoKeyAnywhere(out)
  assert.equal(f.calls.length, 1, 'no automatic retries')
})

test('402 billing error falls back', async () => {
  const out = await draftReport(request, config(), fakeFetch('credit-402'))
  assertFallback(out, 'credit'); assertNoKeyAnywhere(out)
})

test('"credit balance too low" (400) falls back as a credit problem', async () => {
  const out = await draftReport(request, config(), fakeFetch('credit-400'))
  assertFallback(out, 'credit'); assertNoKeyAnywhere(out)
})

test('401 bad key falls back', async () => {
  const out = await draftReport(request, config(), fakeFetch('auth-401'))
  assertFallback(out, 'auth'); assertNoKeyAnywhere(out)
})

test('network error falls back', async () => {
  const f = async () => { throw new TypeError('fetch failed') }
  const out = await draftReport(request, config(), f)
  assertFallback(out, 'network'); assertNoKeyAnywhere(out)
})

test('invalid JSON in the model text falls back', async () => {
  const out = await draftReport(request, config(), fakeFetch('invalid-json'))
  assertFallback(out, 'invalid_output'); assertNoKeyAnywhere(out)
})

test('missing key falls back with no network call', async () => {
  const f = fakeFetch('success')
  for (const missing of [undefined, '']) {
    const out = await draftReport(request, config({ ANTHROPIC_API_KEY: missing }), f)
    assertFallback(out, 'no_key')
  }
  assert.equal(f.calls.length, 0)
})

test('the key never reaches log lines, even when the vendor message echoes it', async () => {
  const echo = async () => new Response(JSON.stringify({ type: 'error', error: { type: 'api_error', message: `Bad key ${KEY}` } }), { status: 500, headers: { 'content-type': 'application/json' } })
  const out = await draftReport(request, config(), echo)
  assertFallback(out, 'http_error')
  assert.ok(lines.length > 0, 'a failure line should be logged')
  assertNoKeyAnywhere(out)
})

test('OpenAI is opt-in only: AI_PROVIDER=openai without an OpenAI key falls back and never calls Anthropic', async () => {
  const f = fakeFetch('success')
  const out = await draftReport(request, config({ AI_PROVIDER: 'openai', OPENAI_API_KEY: undefined }), f)
  assertFallback(out, 'no_key')
  assert.equal(f.calls.length, 0)
})

test('Claude stays the provider when an OpenAI key is also set (OpenAI only by AI_PROVIDER=openai)', () => {
  const both = config({ OPENAI_API_KEY: 'test-openai-not-real-0002' }) // gitleaks:allow (fictional test value)
  assert.equal(selectProvider(both).name, 'anthropic')
  assert.equal(selectProvider(both).model, ANTHROPIC_MODEL)
  assert.equal(selectProvider({ ...both, AI_PROVIDER: 'openai' }).name, 'openai')
})
