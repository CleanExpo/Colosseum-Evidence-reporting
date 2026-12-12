// Two separate businesses must never see or change each other's evidence or credits.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { register, upload, workspace, orgIdOf, credits, pendingPayment, signedEvent, sendWebhook, completedSession, uid, PNG, closeDb, docRef, newJobRef } from './helpers.mjs'
after(closeDb)

test('another business cannot download my evidence file', async () => {
  const a = await register(); const b = await register()
  const up = await upload(a.client, { ref: docRef() })
  assert.equal(up.status, 201)
  assert.equal((await a.client.call(`/api/files/${up.ref}`)).status, 200)
  assert.equal((await b.client.call(`/api/files/${up.ref}`)).status, 404)
})

test('another business using the same record ref gets its own record and mine is unchanged', async () => {
  const a = await register(); const b = await register()
  const ref = docRef()
  await upload(a.client, { ref, name: 'a-original.png' })
  const text = Buffer.from('fictional note from business B\n')
  assert.equal((await upload(b.client, { ref, name: 'b-note.txt', type: 'text/plain', bytes: text, kind: 'Inspection notes' })).status, 201)
  const mine = await a.client.call(`/api/files/${ref}`)
  assert.equal(mine.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(mine.buf), PNG)
})

test('my workspace never lists another business\'s records', async () => {
  const a = await register(); const b = await register()
  const marker = `only-a-${uid()}.png`
  await upload(a.client, { name: marker })
  const wb = await workspace(b.client)
  assert.ok(!JSON.stringify(wb).includes(marker))
  const wa = await workspace(a.client)
  assert.ok(JSON.stringify(wa).includes(marker))
})

test('a payment for one business credits only that business', async () => {
  const a = await register(); const b = await register()
  const orgA = await orgIdOf(a.email); const orgB = await orgIdOf(b.email)
  const beforeB = await credits(orgB)
  const session = await pendingPayment(orgA)
  assert.equal((await sendWebhook(signedEvent('checkout.session.completed', completedSession(session)))).status, 200)
  assert.equal(await credits(orgA), 50)
  assert.equal(await credits(orgB), beforeB)
})

test('another business cannot export against my job by sending its ref', async () => {
  const a = await register(); const b = await register()
  // Both workspaces start with the same sample job refs; the export must land in the caller's own workspace only.
  const r = await b.client.call('/api/reports/export', { method: 'POST', json: { jobRef: 'CL-2025-041', mode: 'free' } })
  assert.equal(r.status, 200)
  const wa = await workspace(a.client)
  assert.equal(wa.store.exports.length, 0)
})

test('another business cannot export a job that only I hold', async () => {
  const a = await register(); const b = await register()
  const orgB = await orgIdOf(b.email)
  const ref = newJobRef()
  const job = { id: ref, name: 'Fictional job held by A only', address: '', client: '', incidentDate: '', assigned: '', description: '', status: 'Evidence gathering', updated: 'Just now' }
  assert.equal((await a.client.call('/api/workspace/sync', { method: 'PUT', json: { jobs: { create: [job], remove: [] } } })).status, 200)
  const creditsB = await credits(orgB)
  const r = await b.client.call('/api/reports/export', { method: 'POST', json: { jobRef: ref, mode: 'free' } })
  assert.equal(r.status, 404)
  assert.equal((await workspace(a.client)).store.exports.length, 0)
  assert.equal((await workspace(b.client)).store.exports.length, 0)
  assert.equal(await credits(orgB), creditsB)
  assert.equal((await a.client.call('/api/reports/export', { method: 'POST', json: { jobRef: ref, mode: 'free' } })).status, 200)
})

// Verdict round 5 (UNI-3904): an upload key from another business never fills this business's record.
import { db as tdb } from './helpers.mjs'
test('an upload carrying another business key is refused and fills nothing', async () => {
  const a = await register(), b = await register()
  const ja = newJobRef(), jb = newJobRef()
  const rec = (id, jobId) => ({ id, jobId, name: 'Fictional', type: 'Photographs', date: '02 Jan 2026', size: '1 KB', status: 'Needs review' }), job = id => ({ id, name: 'Job', address: '', client: '', incidentDate: '', assigned: '', description: '', status: 'Evidence gathering', updated: 'Just now' })
  const madeA = await a.client.call('/api/workspace/sync', { method: 'PUT', json: { jobs: { create: [job(ja)] }, records: { create: [rec('DOC-995', ja)] } } })
  assert.equal(madeA.status, 200, JSON.stringify(madeA.data))
  assert.equal((await b.client.call('/api/workspace/sync', { method: 'PUT', json: { jobs: { create: [job(jb)] }, records: { create: [rec('DOC-995', jb)] } } })).status, 200)
  const r = await upload(b.client, { ref: 'DOC-995', jobRef: jb, withRecord: false, key: madeA.data?.uploadKeys?.['DOC-995'] })
  assert.equal(r.status, 409, JSON.stringify(r.data))
  assert.equal(r.data?.code, 'record_missing')
  const rows = (await tdb().query('SELECT "fileSize" AS v FROM "Record" WHERE ref = $1 AND "organisationId" IN ($2, $3)', ['DOC-995', await orgIdOf(a.email), await orgIdOf(b.email)])).rows.map(x => x.v)
  assert.deepEqual(rows, [null, null])
})
