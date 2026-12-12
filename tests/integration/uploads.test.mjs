import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { Client, register, upload, PNG, uid, db, orgIdOf, closeDb, newJobRef } from './helpers.mjs'
after(closeDb)

test('a photo uploads and downloads byte for byte', async () => {
  const { client } = await register()
  const up = await upload(client)
  assert.equal(up.status, 201)
  const down = await client.call(`/api/files/${up.ref}`)
  assert.equal(down.status, 200)
  assert.equal(down.headers.get('content-type'), 'image/png')
  assert.equal(down.headers.get('x-content-type-options'), 'nosniff')
  assert.deepEqual(Buffer.from(down.buf), PNG)
})

test('a file whose contents do not match its type is refused', async () => {
  const { client } = await register()
  const r = await upload(client, { bytes: Buffer.from('this is plain text, not a picture'), type: 'image/png' })
  assert.equal(r.status, 415)
})

test('an unsupported type is refused', async () => {
  const { client } = await register()
  const r = await upload(client, { name: 'tool.exe', type: 'application/x-msdownload', bytes: Buffer.from('MZ fictional') })
  assert.equal(r.status, 415)
})

test('an empty file is refused', async () => {
  const { client } = await register()
  const r = await upload(client, { name: 'empty.txt', type: 'text/plain', bytes: Buffer.alloc(0) })
  assert.ok([400, 422].includes(r.status), `got ${r.status}`)
})

test('a file over the size limit is refused', async () => {
  const { client } = await register()
  const big = Buffer.alloc(2 * 1024 * 1024 + 10, 0x61) // harness sets UPLOAD_MAX_MB=1
  const r = await upload(client, { name: 'big.txt', type: 'text/plain', bytes: big })
  assert.equal(r.status, 413)
})

// The request-size precheck allows 1 MB of slack for form overhead, so only the file-size check
// stops a file just over the limit. A mutation run showed the test above could not see that check.
test('a file just over the size limit is refused even inside the request slack', async () => {
  const { client } = await register()
  const justOver = Buffer.alloc(1024 * 1024 + 50 * 1024, 0x61) // 1.05 MB against UPLOAD_MAX_MB=1
  const r = await upload(client, { name: 'just-over.txt', type: 'text/plain', bytes: justOver })
  assert.equal(r.status, 413)
})

test('an upload to a job that does not exist is refused', async () => {
  const { client } = await register()
  // A key is required (UNI-3904); a placeholder one lets the request reach the job check this test is about.
  const r = await upload(client, { jobRef: newJobRef(), key: 'ck-no-such-record-0000000000' })
  assert.equal(r.status, 404)
})

test('signed out uploads are refused', async () => {
  const r = await upload(new Client())
  assert.equal(r.status, 401)
})

test('uploads are recorded in the audit log for the right business', async () => {
  const { client, email } = await register()
  const up = await upload(client)
  const org = await orgIdOf(email)
  const rows = (await db().query('SELECT meta FROM "AuditEvent" WHERE "organisationId" = $1 AND action = $2', [org, 'file.uploaded'])).rows
  assert.ok(rows.some(r => r.meta.ref === up.ref))
})
