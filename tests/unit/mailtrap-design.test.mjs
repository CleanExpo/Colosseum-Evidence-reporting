// Design guards for the Mailtrap client (UNI-3890 discovery round).
// 1. Every email carries the neutral evidence report wording, added by the sender itself, so no template, encoding
//    trick or person's name can produce an email without it (and no name can block a reset email).
// 2. A failed or unsent email logs an allow-list only: the HTTP status (when there is one) and one reason word.
//    No part of the message (subject, body, recipient) and no text from Mailtrap reaches a log, so neither the
//    token nor a reset link can leak that way.
// 3. package.json declares each script once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sendMail, NEUTRAL_REPORT_NOTE } from '../../lib/server/mailtrap.ts'
import { resetPasswordEmail } from '../../lib/server/email-templates.ts'

const TOKEN = 'fictional_abcdefghijklmnopqrstuvwxyz0123456789' // gitleaks:allow (fictional test value, never a real token)

function harness(response) {
  const calls = [], logs = []
  const fetch = async (url, init) => {
    calls.push({ url, init })
    return response ?? new Response(JSON.stringify({ success: true, message_ids: ['m1'] }), { status: 200 })
  }
  const log = { warn: (m, meta) => logs.push(['warn', m, meta]), error: (m, meta) => logs.push(['error', m, meta]) }
  return { calls, logs, opts: { token: TOKEN, from: 'Colosseum <no-reply@example.test>', fetch, log, print: () => {}, nodeEnv: 'production' } }
}
// What a reader sees in the HTML: comments removed (a note inside a comment is invisible).
const visibleHtml = html => html.replace(/<!--[\s\S]*?(-->|$)/g, '')

const cases = [
  ['plain body that never says report', { subject: 'Hello', text: 'Hello there.', html: '<p>Hello there.</p>' }],
  ['report written with an HTML entity', { subject: 'Ready', text: '', html: '<p>Your re&#112;ort is ready.</p>' }],
  ['report split across tags', { subject: 'Ready', text: '', html: '<p>Your re<strong>port</strong> is ready.</p>' }],
  ['note hidden in an HTML comment', { subject: 'Ready', text: '', html: `<p>Your report is ready.</p><!-- ${NEUTRAL_REPORT_NOTE} -->` }],
  ['report only in the subject', { subject: 'Your report is ready', text: '', html: '<p>Ready.</p>' }],
  ['unclosed comment swallowing the rest', { subject: 'Ready', text: 'Your report.', html: '<p>Your report.</p><!-- ' }],
  ['reset email for a person named Report', { ...resetPasswordEmail('Report Smith', 'https://app.example.test/reset-password?token=abc') }],
]

for (const [name, m] of cases) {
  test(`every email carries the visible neutral wording: ${name}`, async () => {
    const h = harness()
    const r = await sendMail({ to: 'alex@example.test', ...m }, h.opts)
    assert.deepEqual(r, { sent: true }, 'the email is sent')
    assert.equal(h.calls.length, 1)
    const body = JSON.parse(h.calls[0].init.body)
    assert.ok(body.text.includes(NEUTRAL_REPORT_NOTE), 'plain-text body carries the note')
    assert.ok(visibleHtml(body.html).includes(NEUTRAL_REPORT_NOTE), 'HTML body carries the note outside any comment')
  })
}

test('a token echoed after 280 characters of error body leaves no fragment in the log', async () => {
  const h = harness(new Response('x'.repeat(280) + TOKEN, { status: 401 }))
  assert.deepEqual(await sendMail({ to: 'alex@example.test', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' }, h.opts), { sent: false })
  const logged = JSON.stringify(h.logs)
  for (let n = 8; n <= TOKEN.length; n++) assert.ok(!logged.includes(TOKEN.slice(0, n)), `log holds the first ${n} characters of the token`)
})

// The vendor's own words never reach the log: they can echo the reset link or other mail content.
const SENTINEL = 'VENDOR_TEXT_SENTINEL https://app.example.test/reset-password?token=secret-reset-value'
const send = o => sendMail({ to: 'alex@example.test', subject: 'Hi', text: 'Hi', html: '<p>Hi</p>' }, o)

test('a Mailtrap error body never reaches the log: only the status and a fixed reason', async () => {
  const h = harness(new Response(SENTINEL, { status: 400 }))
  assert.deepEqual(await send(h.opts), { sent: false })
  const logged = JSON.stringify(h.logs)
  assert.ok(!logged.includes('VENDOR_TEXT_SENTINEL') && !logged.includes('secret-reset-value'), logged)
  assert.deepEqual(h.logs.map(l => l[2]), [{ status: 400, reason: 'http_error' }])
})

// No part of the message reaches a log: a subject or recipient carrying the token or a reset link must not leak.
const leaky = { to: `${TOKEN}@example.test`, subject: `${TOKEN} ${SENTINEL}`, text: SENTINEL, html: `<p>${SENTINEL}</p>` }
const noLeak = logs => {
  const logged = JSON.stringify(logs)
  assert.ok(!logged.includes(TOKEN.slice(0, 12)) && !logged.includes('secret-reset-value') && !logged.includes('VENDOR_TEXT_SENTINEL'), logged)
}
test('message content never reaches the log: HTTP error', async () => {
  const h = harness(new Response('bad', { status: 400 }))
  assert.deepEqual(await sendMail(leaky, h.opts), { sent: false })
  assert.equal(h.logs.length, 1); noLeak(h.logs)
})
test('message content never reaches the log: network error', async () => {
  const h = harness()
  assert.deepEqual(await sendMail(leaky, { ...h.opts, fetch: async () => { throw new Error('down') } }), { sent: false })
  assert.equal(h.logs.length, 1); noLeak(h.logs)
})
test('message content never reaches the log: not configured in production', async () => {
  const h = harness()
  assert.deepEqual(await sendMail(leaky, { ...h.opts, token: undefined }), { sent: false })
  assert.equal(h.logs.length, 1); noLeak(h.logs)
})

test('a thrown network error never reaches the log: only a fixed reason', async () => {
  const h = harness()
  const opts = { ...h.opts, fetch: async () => { throw new Error(SENTINEL) } }
  assert.deepEqual(await send(opts), { sent: false })
  const logged = JSON.stringify(h.logs)
  assert.ok(!logged.includes('VENDOR_TEXT_SENTINEL') && !logged.includes('secret-reset-value'), logged)
  assert.deepEqual(h.logs.map(l => l[2]), [{ reason: 'network' }])
})

test('a timeout is logged as a timeout, with no vendor text', async () => {
  const h = harness()
  const err = new Error(SENTINEL); err.name = 'TimeoutError'
  const opts = { ...h.opts, fetch: async () => { throw err } }
  assert.deepEqual(await send(opts), { sent: false })
  assert.deepEqual(h.logs.map(l => l[2]), [{ reason: 'timeout' }])
})

test('package.json declares each script once', () => {
  const raw = readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
  // Line by line: script commands can contain braces, so a brace-matching pattern stops early.
  const lines = raw.split('\n')
  const start = lines.findIndex(l => /^\s*"scripts"\s*:\s*\{\s*$/.test(l))
  const end = lines.findIndex((l, i) => i > start && /^\s*\},?\s*$/.test(l))
  const keys = lines.slice(start + 1, end).map(l => /^\s*"([^"]+)"\s*:/.exec(l)?.[1]).filter(Boolean)
  assert.ok(keys.length > 3, 'found the scripts block')
  const dupes = keys.filter((k, i) => keys.indexOf(k) !== i)
  assert.deepEqual(dupes, [])
})
