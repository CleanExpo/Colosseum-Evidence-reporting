// UNI-3902: every API route that writes or looks up a job, record or finding id refuses an id outside the one
// format in lib/ids.ts with a 422, and accepts a well-formed one (positive controls).
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { register, upload, closeDb, docRef, newJobRef, PNG } from './helpers.mjs'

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
  ['a finding citing a badly formed record', { findings: { upsert: [{ ...finding('F-92'), support: ['DOC_999'] }] } }],
  ['a finding cut against by a badly formed record', { findings: { upsert: [{ ...finding('F-93'), conflict: ['LONGRECORDCODE-999 · note'] }] } }],
  ['a selected job id in another format', { settings: { selectedJobId: 'JOB-1' } }],
  ['a reviewed-sections key in another format', { settings: { reviewed: { 'JOB-1': ['Executive summary'] } } }],
  ['a requested finding id in another format', { settings: { requested: ['F_01'] } }],
]) {
  test(`sync refuses ${name} with 422`, async () => {
    const { client } = await register()
    const r = await sync(client, body)
    assert.equal(r.status, 422)
    // Refused by the id format itself, not later by the database (a missing job gives code missing_job).
    assert.equal(r.data?.code, 'validation')
  })
}

test('positive control: well-formed references and settings are accepted', async () => {
  const { client } = await register()
  const r = await sync(client, { findings: { upsert: [{ ...finding('F-94'), support: ['DOC-015 · Leak report, p. 1'], conflict: ['DOC-016'] }] }, settings: { selectedJobId: 'CL-2025-041', reviewed: { 'CL-2025-041': ['Executive summary'] }, requested: ['F-01'] } })
  assert.equal(r.status, 200)
})

test('a second file for a record that already holds one is refused, and the first file stays', async () => {
  const { client } = await register()
  const ref = docRef()
  assert.equal((await upload(client, { ref, name: 'first.png' })).status, 201)
  const second = await upload(client, { ref, name: 'second.txt', type: 'text/plain', bytes: Buffer.from('a different file'), kind: 'Inspection notes' })
  assert.equal(second.status, 409)
  assert.equal(second.data?.code, 'record_has_file')
  const kept = await client.call(`/api/files/${ref}`)
  assert.equal(kept.status, 200)
  assert.ok(kept.buf.equals(PNG), 'the first file is still stored')
})

// Same-moment uploads: exactly one wins, every other gets 409, and the stored file is the winner's.
async function race(client, ref) {
  const files = Array.from({ length: 6 }, (_, i) => Buffer.from(`fictional file number ${i}`))
  const answers = await Promise.all(files.map((bytes, i) => upload(client, { ref, name: `f${i}.txt`, type: 'text/plain', bytes, kind: 'Inspection notes' })))
  const won = answers.map((r, i) => [r.status, i]).filter(([st]) => st === 201)
  assert.equal(won.length, 1, `exactly one upload wins, got statuses ${answers.map(r => r.status)}`)
  assert.ok(answers.every(r => r.status === 201 || (r.status === 409 && r.data?.code === 'record_has_file')), `${answers.map(r => r.status)}`)
  const kept = await client.call(`/api/files/${ref}`)
  assert.ok(kept.buf.equals(files[won[0][1]]), 'the stored file is the one whose upload won')
}

test('uploads to the same new record at the same moment: one wins, the rest get 409', async () => {
  const { client } = await register()
  await race(client, docRef())
})

test('uploads at the same moment to a record saved without a file: one wins, the rest get 409', async () => {
  const { client } = await register()
  const ref = docRef()
  assert.equal((await sync(client, { records: { upsert: [record(ref)] } })).status, 200)
  await race(client, ref)
})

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
