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
