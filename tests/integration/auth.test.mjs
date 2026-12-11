import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { Client, register, PASSWORD, uid, closeDb } from './helpers.mjs'
after(closeDb)

test('register creates a signed-in session', async () => {
  const { client, email } = await register()
  const me = await client.call('/api/auth/me')
  assert.equal(me.status, 200)
  assert.equal(me.data.user.email, email)
})

test('signed out: workspace is 401 with an error code', async () => {
  const r = await new Client().call('/api/workspace')
  assert.equal(r.status, 401)
  assert.equal(r.data.code, 'unauthenticated')
})

test('weak password is refused', async () => {
  const r = await new Client().call('/api/auth/register', { method: 'POST', json: { name: 'Fictional Tester', email: `it-${uid()}@example.test`, password: 'password123', organisation: 'Fictional Co' } })
  assert.equal(r.status, 422)
})

test('duplicate email is refused with 409', async () => {
  const { email } = await register()
  const r = await new Client().call('/api/auth/register', { method: 'POST', json: { name: 'Fictional Tester', email, password: PASSWORD, organisation: 'Fictional Co' } })
  assert.equal(r.status, 409)
})

test('login: wrong password 401, right password 200', async () => {
  const { email } = await register()
  const c = new Client()
  assert.equal((await c.call('/api/auth/login', { method: 'POST', json: { email, password: 'not the password at all' } })).status, 401)
  const ok = await c.call('/api/auth/login', { method: 'POST', json: { email, password: PASSWORD } })
  assert.equal(ok.status, 200)
  assert.equal((await c.call('/api/workspace')).status, 200)
})

test('logout ends the session', async () => {
  const { client } = await register()
  assert.equal((await client.call('/api/auth/logout', { method: 'POST' })).status, 200)
  assert.equal((await client.call('/api/workspace')).status, 401)
})

test('a forged session cookie is refused', async () => {
  const c = new Client()
  c.cookie = 'colosseum_session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged'
  assert.equal((await c.call('/api/workspace')).status, 401)
})

test('cross-site register is blocked', async () => {
  const r = await new Client().call('/api/auth/register', { method: 'POST', origin: 'https://evil.example', json: { name: 'Fictional Tester', email: `it-${uid()}@example.test`, password: PASSWORD, organisation: 'Fictional Co' } })
  assert.equal(r.status, 403)
})

// Password reset through the fake Mailtrap the harness starts (MAILTRAP_API_BASE). No real mail is sent.
const sentMail = async () => (await fetch(process.env.TEST_MAIL_URL + '/__sent')).json()
const sentTo = async email => (await sentMail()).filter(m => m.body?.to?.[0]?.email === email)
const forgot = email => new Client().call('/api/auth/forgot-password', { method: 'POST', json: { email } })
// Mail is sent after the answer goes back, so a test waits for it to arrive (up to 10 seconds).
const mailFor = async (email, count = 1) => {
  const until = Date.now() + 10_000
  for (;;) {
    const m = await sentTo(email)
    if (m.length >= count || Date.now() > until) return m
    await new Promise(r => setTimeout(r, 100))
  }
}

test('forgot-password: same answer for a known and an unknown address; mail only goes to the known one', async () => {
  const { email } = await register()
  const unknown = `it-nobody-${uid()}@example.test`
  const known = await forgot(email)
  const none = await forgot(unknown)
  assert.equal(known.status, 200)
  assert.equal(none.status, 200)
  assert.deepEqual(known.data, none.data)
  assert.equal((await sentTo(unknown)).length, 0)
  const mails = await mailFor(email)
  assert.equal(mails.length, 1)
  const m = mails[0]
  assert.equal(m.authorization, `Bearer ${process.env.TEST_MAILTRAP_TOKEN}`)
  assert.equal(m.body.from.email, 'no-reply@example.test')
  assert.equal(m.body.subject, 'Reset your Colosseum password')
  assert.ok(!JSON.stringify(known.data).includes(process.env.TEST_MAILTRAP_TOKEN))
  assert.match(m.body.text, /\/reset-password\?token=[\w-]{20,}/)
})

test('forgot-password: the emailed link really resets the password, once', async () => {
  const { email } = await register()
  await forgot(email)
  const token = /token=([\w-]{20,})/.exec((await mailFor(email))[0].body.text)[1]
  const next = 'a brand new lantern phrase 77'
  const used = await new Client().call('/api/auth/reset-password', { method: 'POST', json: { token, password: next } })
  assert.equal(used.status, 200)
  assert.equal((await new Client().call('/api/auth/login', { method: 'POST', json: { email, password: next } })).status, 200)
  assert.equal((await new Client().call('/api/auth/reset-password', { method: 'POST', json: { token, password: next } })).status, 410)
})

test('forgot-password: when Mailtrap fails, the answer is still the same 200 and no token leaks', async () => {
  // The fake answers HTTP 500 for any recipient starting with fail-.
  const { email } = await register(new Client(), { })
  const failEmail = `fail-${uid()}@example.test`
  const r = await new Client().call('/api/auth/register', { method: 'POST', json: { name: 'Fictional Tester', email: failEmail, password: PASSWORD, organisation: `Fictional Co ${uid()}` } })
  assert.equal(r.status, 201)
  const ok = await forgot(email)
  const failing = await forgot(failEmail)
  assert.equal(failing.status, 200)
  assert.deepEqual(failing.data, ok.data)
  assert.equal((await mailFor(failEmail)).length, 1, 'the app did try to send')
  assert.ok(!JSON.stringify(failing.data).includes(process.env.TEST_MAILTRAP_TOKEN))
})

test('forgot-password: a slow mail server does not make a known address answer slower than an unknown one', async () => {
  // The fake answers slow- recipients after 2 seconds. If the route waited for the mail, the known address
  // would take over 2 seconds and the unknown one would not, which tells an attacker who has an account.
  const slow = `slow-${uid()}@example.test`
  const r = await new Client().call('/api/auth/register', { method: 'POST', json: { name: 'Fictional Tester', email: slow, password: PASSWORD, organisation: `Fictional Co ${uid()}` } })
  assert.equal(r.status, 201)
  const time = async email => { const t = Date.now(); const res = await forgot(email); return { ms: Date.now() - t, res } }
  const known = await time(slow)
  const unknown = await time(`slow-nobody-${uid()}@example.test`)
  assert.equal(known.res.status, 200)
  assert.deepEqual(known.res.data, unknown.res.data)
  assert.ok(known.ms < 1000, `known address answered in ${known.ms} ms; it must not wait for the mail server`)
  assert.ok(Math.abs(known.ms - unknown.ms) < 1000, `known ${known.ms} ms vs unknown ${unknown.ms} ms`)
  assert.equal((await mailFor(slow)).length, 1, 'the reset email is still sent')
})
