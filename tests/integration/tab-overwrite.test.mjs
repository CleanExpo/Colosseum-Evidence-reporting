// UNI-3904: two open tabs on one organisation can pick the same number for a new job or finding. The workspace sync
// must never let the second tab's new item replace the first tab's saved one. New items go in a `create` list, which
// never overwrites; a taken id gets 409 id_taken with the ids the organisation holds, so the tab can renumber.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { register, closeDb, db, orgIdOf, newJobRef, upload, PNG } from './helpers.mjs'

after(closeDb)

const job = (id, name = 'Fictional job') => ({ id, name, address: '', client: '', incidentDate: '', assigned: '', description: '', status: 'Evidence gathering', updated: 'Just now' })
const finding = (id, jobId, title = 'Fictional finding') => ({ id, jobId, title, body: '', status: 'Not reviewed', support: [], conflict: [], gap: '', question: '', holder: '' })
const sync = (client, json) => client.call('/api/workspace/sync', { method: 'PUT', json })
const stored = async (table, email, ref, column) => (await db().query(`SELECT "${column}" AS v FROM "${table}" WHERE "organisationId" = $1 AND ref = $2`, [await orgIdOf(email), ref])).rows.map(r => r.v)

async function withJob() {
  const { client, email } = await register()
  const j = newJobRef()
  const r = await sync(client, { jobs: { create: [job(j, 'Tab A job')] } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return { client, email, j }
}

test('a new finding whose id another tab already saved gets 409 and the saved finding stays', async () => {
  const { client, email, j } = await withJob()
  assert.equal((await sync(client, { findings: { create: [finding('F-31', j, 'Tab A finding')] } })).status, 200)
  const second = await sync(client, { findings: { create: [finding('F-31', j, 'Tab B finding')] } })
  assert.equal(second.status, 409, JSON.stringify(second.data))
  assert.equal(second.data?.code, 'id_taken')
  assert.ok(second.data?.held?.findings?.includes('F-31'), JSON.stringify(second.data))
  assert.deepEqual(await stored('Finding', email, 'F-31', 'title'), ['Tab A finding'])
})

test('a new job whose id another tab already saved gets 409 and the saved job stays', async () => {
  const { client, email, j } = await withJob()
  const second = await sync(client, { jobs: { create: [job(j, 'Tab B job')] } })
  assert.equal(second.status, 409, JSON.stringify(second.data))
  assert.equal(second.data?.code, 'id_taken')
  assert.ok(second.data?.held?.jobs?.includes(j), JSON.stringify(second.data))
  assert.deepEqual(await stored('Job', email, j, 'name'), ['Tab A job'])
})

test('a refused save writes nothing: the other items in the same request are not stored', async () => {
  const { client, email, j } = await withJob()
  assert.equal((await sync(client, { findings: { create: [finding('F-41', j)] } })).status, 200)
  const r = await sync(client, { findings: { create: [finding('F-42', j), finding('F-41', j, 'Tab B finding')] } })
  assert.equal(r.status, 409)
  assert.deepEqual(await stored('Finding', email, 'F-42', 'title'), [])
})

test('six tabs creating the same finding at the same moment: one wins, the rest get 409', async () => {
  const { client, email, j } = await withJob()
  const answers = await Promise.all(Array.from({ length: 6 }, (_, i) => sync(client, { findings: { create: [finding('F-51', j, `Tab ${i}`)] } })))
  const won = answers.map((r, i) => [r.status, i]).filter(([s]) => s === 200)
  assert.equal(won.length, 1, `statuses ${answers.map(r => r.status)}`)
  assert.ok(answers.every(r => r.status === 200 || (r.status === 409 && r.data?.code === 'id_taken')), `${answers.map(r => r.status)}`)
  assert.deepEqual(await stored('Finding', email, 'F-51', 'title'), [`Tab ${won[0][1]}`])
})

test('positive control: an edit to a saved finding is stored', async () => {
  const { client, email, j } = await withJob()
  assert.equal((await sync(client, { findings: { create: [finding('F-61', j, 'First wording')] } })).status, 200)
  const r = await sync(client, { findings: { update: [finding('F-61', j, 'Edited wording')] } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(await stored('Finding', email, 'F-61', 'title'), ['Edited wording'])
})

test('an edit to a finding another tab removed puts it back instead of failing', async () => {
  const { client, email, j } = await withJob()
  const r = await sync(client, { findings: { update: [finding('F-71', j, 'Kept edit')] } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(await stored('Finding', email, 'F-71', 'title'), ['Kept edit'])
})

for (const [name, body] of [['jobs', { jobs: { upsert: [job('CL-2025-041')] } }], ['findings', { findings: { upsert: [finding('F-81', 'CL-2025-041')] } }]]) {
  test(`the old ${name} upsert list is refused with 422, so a stale tab never drops changes silently`, async () => {
    const { client } = await register()
    const r = await sync(client, body)
    assert.equal(r.status, 422, JSON.stringify(r.data))
  })
}

test('another business may use the same new number, and a 409 never lists another business ids', async () => {
  const a = await withJob()
  assert.equal((await sync(a.client, { findings: { create: [finding('F-91', a.j, 'Business A finding')] } })).status, 200)
  const b = await register()
  const r = await sync(b.client, { jobs: { create: [job(a.j, 'Business B job')] } })
  assert.equal(r.status, 200, 'the same job number in another business is not a clash')
  const clash = await sync(b.client, { jobs: { create: [job(a.j, 'Business B again')] } })
  assert.equal(clash.status, 409)
  assert.ok(!clash.data.held.findings.includes('F-91'), 'business A finding id must not appear in business B held list')
  assert.deepEqual(await stored('Job', a.email, a.j, 'name'), ['Tab A job'])
})

// Verdict round 2 (Codex, 7877612): records were still upserted, so a second tab's new record could overwrite a record
// another tab saved, and its later removal deleted that tab's row and file. Records now follow the same create-only rule.
const record = (id, jobId, name = 'Fictional record') => ({ id, jobId, name, type: 'Photographs', date: '02 Jan 2026', size: '1 KB', status: 'Needs review' })

test('a new record whose id another tab already saved gets 409 and the saved record and its file stay', async () => {
  const { client, email, j } = await withJob()
  const ref = 'DOC-910'
  assert.equal((await sync(client, { records: { create: [record(ref, j, 'Tab A record')] } })).status, 200)
  const up = await upload(client, { ref, jobRef: j })
  assert.equal(up.status, 201, JSON.stringify(up.data))
  const second = await sync(client, { records: { create: [record(ref, j, 'Tab B record')] } })
  assert.equal(second.status, 409, JSON.stringify(second.data))
  assert.equal(second.data?.code, 'id_taken')
  assert.ok(second.data?.held?.records?.includes(ref), JSON.stringify(second.data))
  assert.deepEqual(await stored('Record', email, ref, 'name'), ['evidence.png'])
  assert.equal((await stored('Record', email, ref, 'fileSize'))[0], PNG.length)
})

test('after renumbering, the second tab saves and removes only its own record; the first tab keeps its file', async () => {
  const { client, email, j } = await withJob()
  assert.equal((await sync(client, { records: { create: [record('DOC-920', j, 'Tab A record')] } })).status, 200)
  assert.equal((await upload(client, { ref: 'DOC-920', jobRef: j })).status, 201)
  assert.equal((await sync(client, { records: { create: [record('DOC-920', j, 'Tab B record')] } })).status, 409)
  assert.equal((await sync(client, { records: { create: [record('DOC-921', j, 'Tab B record')] } })).status, 200)
  assert.equal((await sync(client, { records: { remove: ['DOC-921'] } })).status, 200)
  assert.deepEqual(await stored('Record', email, 'DOC-921', 'name'), [])
  assert.equal((await stored('Record', email, 'DOC-920', 'fileSize'))[0], PNG.length)
})

test('positive control: an edit to a saved record is stored', async () => {
  const { client, email, j } = await withJob()
  assert.equal((await sync(client, { records: { create: [record('DOC-930', j, 'First name')] } })).status, 200)
  const r = await sync(client, { records: { update: [record('DOC-930', j, 'Edited name')] } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(await stored('Record', email, 'DOC-930', 'name'), ['Edited name'])
})

test('the old records upsert list is refused with 422, so a stale tab never drops changes silently', async () => {
  const { client, j } = await withJob()
  const r = await sync(client, { records: { upsert: [record('DOC-940', j)] } })
  assert.equal(r.status, 422, JSON.stringify(r.data))
})

// Verdict round 3 (Codex, 8b1e741): when an upload's reply is lost, the browser retries. The retry must not replace or
// lose the stored file; it gets record_has_file, which the browser reads as "already stored".
test('a retried upload after a lost reply gets record_has_file and the stored file stays byte for byte', async () => {
  const { client, email, j } = await withJob()
  assert.equal((await sync(client, { records: { create: [record('DOC-950', j)] } })).status, 200)
  assert.equal((await upload(client, { ref: 'DOC-950', jobRef: j })).status, 201)
  const retry = await upload(client, { ref: 'DOC-950', jobRef: j, bytes: Buffer.concat([PNG, Buffer.from([0])]) })
  assert.equal(retry.status, 409, JSON.stringify(retry.data))
  assert.equal(retry.data?.code, 'record_has_file')
  const down = await client.call('/api/files/DOC-950')
  assert.equal(down.status, 200)
  assert.deepEqual(Buffer.from(down.buf), PNG)
  assert.equal((await stored('Record', email, 'DOC-950', 'fileSize'))[0], PNG.length)
})

// Verdict round 4 (Codex, b9757ae): the upload route only fills an existing record row in the same job. It never
// creates one, so an upload still in flight cannot bring back a record the person deleted.
test('an upload for a record that does not exist is refused and creates nothing', async () => {
  const { client, email, j } = await withJob()
  const r = await upload(client, { ref: 'DOC-960', jobRef: j, withRecord: false, key: 'ck-made-up-key-0000000000' })
  assert.equal(r.status, 409, JSON.stringify(r.data))
  assert.equal(r.data?.code, 'record_missing')
  assert.deepEqual(await stored('Record', email, 'DOC-960', 'name'), [])
})

test('an upload that lands after the record was deleted does not bring it back', async () => {
  const { client, email, j } = await withJob()
  const made = await sync(client, { records: { create: [record('DOC-970', j)] } })
  assert.equal(made.status, 200)
  assert.equal((await sync(client, { records: { remove: ['DOC-970'] } })).status, 200)
  const r = await upload(client, { ref: 'DOC-970', jobRef: j, withRecord: false, key: made.data?.uploadKeys?.['DOC-970'] })
  assert.equal(r.status, 409, JSON.stringify(r.data))
  assert.equal(r.data?.code, 'record_missing')
  assert.deepEqual(await stored('Record', email, 'DOC-970', 'name'), [])
})

test('an upload naming a different job than its record is refused and the record stays empty', async () => {
  const { client, email, j } = await withJob()
  const other = newJobRef()
  const made = await sync(client, { jobs: { create: [job(other, 'Other job')] }, records: { create: [record('DOC-980', j)] } })
  assert.equal(made.status, 200)
  const r = await upload(client, { ref: 'DOC-980', jobRef: other, withRecord: false, key: made.data?.uploadKeys?.['DOC-980'] })
  assert.equal(r.status, 409, JSON.stringify(r.data))
  assert.equal(r.data?.code, 'record_mismatch')
  assert.deepEqual(await stored('Record', email, 'DOC-980', 'fileSize'), [null])
})

// Verdict round 5 (Codex, 2a20783): a fresh tab could create a new record under a number another tab had deleted,
// and a stale upload holding that number then filled the new record with the old file. A record number is reused;
// its server-made upload key is not. An upload must carry the key, and only the row with that key is filled.
test('the save returns a fresh upload key for each record it creates, never the same twice', async () => {
  const { client, j } = await withJob()
  const first = await sync(client, { records: { create: [record('DOC-990', j)] } })
  assert.equal(first.status, 200, JSON.stringify(first.data))
  const k1 = first.data?.uploadKeys?.['DOC-990']
  assert.equal(typeof k1, 'string')
  assert.ok(k1.length >= 20, k1)
  assert.equal((await sync(client, { records: { remove: ['DOC-990'] } })).status, 200)
  const again = await sync(client, { records: { create: [record('DOC-990', j)] } })
  const k2 = again.data?.uploadKeys?.['DOC-990']
  assert.equal(typeof k2, 'string')
  assert.notEqual(k1, k2)
})

test('a stale upload never fills a new record that reused a deleted number', async () => {
  const { client, email, j } = await withJob()
  const tabA = await sync(client, { records: { create: [record('DOC-991', j, 'Tab A record')] } })
  const oldKey = tabA.data?.uploadKeys?.['DOC-991']
  assert.equal((await sync(client, { records: { remove: ['DOC-991'] } })).status, 200, 'tab B deletes it')
  const tabC = await sync(client, { records: { create: [record('DOC-991', j, 'Tab C record')] } })
  assert.equal(tabC.status, 200, 'a fresh tab C creates a new record under the freed number')
  const stale = await upload(client, { ref: 'DOC-991', jobRef: j, withRecord: false, key: oldKey })
  assert.equal(stale.status, 409, JSON.stringify(stale.data))
  assert.equal(stale.data?.code, 'record_missing')
  assert.deepEqual(await stored('Record', email, 'DOC-991', 'fileSize'), [null], 'tab C record stays empty')
  assert.deepEqual(await stored('Record', email, 'DOC-991', 'name'), ['Tab C record'])
  const own = await upload(client, { ref: 'DOC-991', jobRef: j, withRecord: false, key: tabC.data?.uploadKeys?.['DOC-991'] })
  assert.equal(own.status, 201, 'positive control: tab C own upload with its key fills its record')
})

test('an upload without a key is refused and fills nothing', async () => {
  const { client, email, j } = await withJob()
  assert.equal((await sync(client, { records: { create: [record('DOC-992', j)] } })).status, 200)
  const r = await upload(client, { ref: 'DOC-992', jobRef: j, withRecord: false })
  assert.equal(r.status, 422, JSON.stringify(r.data))
  assert.deepEqual(await stored('Record', email, 'DOC-992', 'fileSize'), [null])
})

test('an edit that recreates a removed record returns a new key for it', async () => {
  const { client, j } = await withJob()
  const made = await sync(client, { records: { create: [record('DOC-993', j)] } })
  assert.equal((await sync(client, { records: { remove: ['DOC-993'] } })).status, 200)
  const edited = await sync(client, { records: { update: [record('DOC-993', j, 'Edited')] } })
  assert.equal(edited.status, 200)
  const k = edited.data?.uploadKeys?.['DOC-993']
  assert.equal(typeof k, 'string')
  assert.notEqual(k, made.data?.uploadKeys?.['DOC-993'])
})
