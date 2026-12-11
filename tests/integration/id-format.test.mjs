// UNI-3902: every API route that writes or looks up a job, record or finding id refuses an id outside the one
// format in lib/ids.ts with a 422, and accepts a well-formed one (positive controls).
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { register, upload, closeDb, docRef, newJobRef } from './helpers.mjs'

after(closeDb)

const job = id => ({ id, name: 'Fictional id-format job', address: '', client: '', incidentDate: '', assigned: '', description: '', status: 'Evidence gathering', updated: 'Just now' })
const record = (id, jobId = 'CL-2025-041') => ({ id, jobId, name: 'Fictional record', type: 'Other records', date: '01 Jan 2026', size: '1 KB', status: 'Needs review' })
const finding = (id, jobId = 'CL-2025-041') => ({ id, jobId, title: 'Fictional finding', body: '', status: 'Not reviewed', support: [], conflict: [], gap: '', question: '', holder: '' })
const sync = (client, json) => client.call('/api/workspace/sync', { method: 'PUT', json })

test('positive control: sync accepts well-formed job, record and finding ids', async () => {
  const { client } = await register()
  const j = newJobRef()
  const r = await sync(client, { jobs: { upsert: [job(j)] }, records: { upsert: [record(docRef(), j)] }, findings: { upsert: [finding('F-91', j)] } })
  assert.equal(r.status, 200)
})

for (const [name, body] of [
  ['a job id in another format', { jobs: { upsert: [job('JOB-1')] } }],
  ['a record id with an underscore', { records: { upsert: [record('DOC_999')] } }],
  ['a record id with another prefix', { records: { upsert: [record('LONGRECORDCODE-999')] } }],
  ['a record id with a letter suffix', { records: { upsert: [record('DOC-999A')] } }],
  ['a record pointing at a badly formed job id', { records: { upsert: [record('DOC-901', 'NOPE-1')] } }],
  ['a finding id in another format', { findings: { upsert: [finding('F_01')] } }],
  ['a record removal with a badly formed id', { records: { remove: ['REC-1'] } }],
  ['a job removal with a badly formed id', { jobs: { remove: ['JOB-1'] } }],
  ['a finding removal with a badly formed id', { findings: { remove: ['FINDING-1'] } }],
]) {
  test(`sync refuses ${name} with 422`, async () => {
    const { client } = await register()
    const r = await sync(client, body)
    assert.equal(r.status, 422)
    // Refused by the id format itself, not later by the database (a missing job gives code missing_job).
    assert.equal(r.data?.code, 'validation')
  })
}

test('positive control: an upload with a well-formed record id is accepted', async () => {
  const { client } = await register()
  assert.equal((await upload(client, { ref: docRef() })).status, 201)
})

test('an upload with a badly formed record id is refused with 422', async () => {
  const { client } = await register()
  assert.equal((await upload(client, { ref: 'T-abc123' })).status, 422)
})

test('an upload to a badly formed job id is refused with 422', async () => {
  const { client } = await register()
  assert.equal((await upload(client, { jobRef: 'NOPE-abc' })).status, 422)
})

test('an export for a badly formed job id is refused with 422', async () => {
  const { client } = await register()
  assert.equal((await client.call('/api/reports/export', { method: 'POST', json: { jobRef: 'JOB-1', mode: 'free' } })).status, 422)
})
