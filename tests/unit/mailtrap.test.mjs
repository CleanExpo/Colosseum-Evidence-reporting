// Unit tests for the Mailtrap client. A fake fetch stands in for the network: no real request, no real email.
// Node strips the TypeScript types on import, so the real module is what runs here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sendMail, mailEndpoint, parseFrom, reportWordingProblem, NEUTRAL_REPORT_NOTE, LIVE_BASE, SANDBOX_BASE } from '../../lib/server/mailtrap.ts'
import { resetPasswordEmail } from '../../lib/server/email-templates.ts'

const TOKEN = 'fictional_token_0123456789abcdef' // gitleaks:allow (fictional test value, never a real token)
const msg = { to: 'alex@example.test', subject: 'Reset your Colosseum password', text: 'Plain body https://app.example.test/reset?token=abc', html: '<p>HTML body</p>' }

function harness(response) {
  const calls = [], logs = [], printed = []
  const fetch = async (url, init) => {
    calls.push({ url, init })
    if (response instanceof Error) throw response
    return response ?? new Response(JSON.stringify({ success: true, message_ids: ['m1'] }), { status: 200 })
  }
  const log = { warn: (m, meta) => logs.push(['warn', m, meta]), error: (m, meta) => logs.push(['error', m, meta]) }
  return { calls, logs, printed, opts: { token: TOKEN, from: 'Colosseum <no-reply@example.test>', fetch, log, print: t => printed.push(t), nodeEnv: 'production' } }
}
const everything = h => JSON.stringify([h.logs, h.printed])

test('successful send: exact endpoint, auth header, from/to/subject/body', async () => { // gitleaks:allow (test name, not a secret)
  const h = harness()
  const r = await sendMail(msg, h.opts)
  assert.deepEqual(r, { sent: true })
  assert.equal(h.calls.length, 1)
  const { url, init } = h.calls[0]
  assert.equal(url, 'https://send.api.mailtrap.io/api/send')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers.Authorization, `Bearer ${TOKEN}`)
  assert.equal(init.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(init.body), {
    from: { email: 'no-reply@example.test', name: 'Colosseum' },
    to: [{ email: 'alex@example.test' }],
    subject: msg.subject, text: msg.text, html: msg.html,
  })
  assert.ok(!everything(h).includes(TOKEN), 'token must never be logged')
})

test('sandbox id switches to the sandbox endpoint with the inbox id', async () => {
  const h = harness()
  await sendMail(msg, { ...h.opts, sandboxId: '4242' })
  assert.equal(h.calls[0].url, 'https://sandbox.api.mailtrap.io/api/send/4242')
  assert.equal(mailEndpoint({}), `${LIVE_BASE}/api/send`)
  assert.equal(mailEndpoint({ sandboxId: '7' }), `${SANDBOX_BASE}/api/send/7`)
  assert.equal(mailEndpoint({ apiBase: 'http://127.0.0.1:9/', sandboxId: '7' }), 'http://127.0.0.1:9/api/send/7')
})

test('API error: handled, not sent, a token echoed by the API is not logged', async () => {
  const h = harness(new Response(JSON.stringify({ success: false, errors: [`Unauthorized for ${TOKEN}`] }), { status: 401 }))
  const r = await sendMail(msg, h.opts)
  assert.deepEqual(r, { sent: false })
  assert.equal(h.logs.length, 1)
  assert.equal(h.logs[0][0], 'error')
  assert.equal(h.logs[0][2].status, 401)
  assert.ok(!everything(h).includes(TOKEN), 'token echoed by the API must be redacted')
})

test('network failure: handled, not sent, token not logged', async () => {
  const h = harness(new TypeError(`fetch failed while sending with ${TOKEN}`))
  const r = await sendMail(msg, h.opts)
  assert.deepEqual(r, { sent: false })
  assert.equal(h.logs[0][0], 'error')
  assert.ok(!everything(h).includes(TOKEN))
})

test('missing token: no network call, safe warning in production', async () => {
  const h = harness()
  const r = await sendMail(msg, { ...h.opts, token: undefined })
  assert.deepEqual(r, { sent: false })
  assert.equal(h.calls.length, 0)
  assert.equal(h.logs.length, 1)
  assert.equal(h.logs[0][0], 'warn')
  assert.match(h.logs[0][1], /MAILTRAP_API_TOKEN is not set/)
  assert.equal(h.printed.length, 0, 'production must not print the email (it holds a reset link)')
})

test('missing token in development: prints the email to the terminal, no network call', async () => {
  const h = harness()
  await sendMail(msg, { ...h.opts, token: undefined, nodeEnv: 'development' })
  assert.equal(h.calls.length, 0)
  assert.equal(h.printed.length, 1)
  assert.match(h.printed[0], /Plain body/)
})

test('missing or invalid sender: not sent, no network call', async () => {
  for (const from of [undefined, 'not an address']) {
    const h = harness()
    const r = await sendMail(msg, { ...h.opts, from })
    assert.deepEqual(r, { sent: false })
    assert.equal(h.calls.length, 0)
  }
})

test('parseFrom handles named and bare addresses', () => {
  assert.deepEqual(parseFrom('Colosseum <no-reply@example.test>'), { email: 'no-reply@example.test', name: 'Colosseum' })
  assert.deepEqual(parseFrom('"Colosseum Ltd" <no-reply@example.test>'), { email: 'no-reply@example.test', name: 'Colosseum Ltd' })
  assert.deepEqual(parseFrom('no-reply@example.test'), { email: 'no-reply@example.test' })
  assert.equal(parseFrom('nope'), null)
})

test('wording rule: a body that mentions a report needs the neutral evidence report wording, otherwise it is not sent', async () => {
  const bad = { ...msg, text: 'Your report is ready.', html: '<p>Your report is ready.</p>' }
  assert.match(reportWordingProblem(bad), /neutral evidence report/)
  const h = harness()
  assert.deepEqual(await sendMail(bad, h.opts), { sent: false })
  assert.equal(h.calls.length, 0)
  assert.equal(h.logs[0][0], 'error')

  const good = { ...msg, text: `Your report is ready. ${NEUTRAL_REPORT_NOTE}`, html: `<p>Your report is ready. ${NEUTRAL_REPORT_NOTE}</p>` }
  assert.equal(reportWordingProblem(good), null)
  const h2 = harness()
  assert.deepEqual(await sendMail(good, h2.opts), { sent: true })
  assert.equal(NEUTRAL_REPORT_NOTE, 'This is a neutral evidence report, not a final report and not a health, clearance or compliance finding.')
})

test('the real password reset template does not mention a report and sends as-is', async () => {
  const t = resetPasswordEmail('Alex Tester', 'https://app.example.test/reset-password?token=abc')
  assert.equal(reportWordingProblem(t), null)
  const h = harness()
  assert.deepEqual(await sendMail({ to: 'alex@example.test', ...t }, h.opts), { sent: true })
  assert.match(JSON.parse(h.calls[0].init.body).text, /reset-password\?token=abc/)
})
