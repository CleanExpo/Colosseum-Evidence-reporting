// UNI-3904, verdict round 6: new job, record and finding numbers come from the server before the browser lets anything
// hold them. Each business has one counter per kind. A number is issued once, never twice, never after a delete, and
// always above every number the business already holds (including the sample job every workspace starts with).
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { register, closeDb, workspace, Client } from './helpers.mjs'
import { idNumber, JOB_ID, RECORD_ID, FINDING_ID } from '../../lib/ids.ts'

after(closeDb)
const reserve = (client, kind, count) => client.call('/api/workspace/ids', { method: 'POST', json: { kind, count } })
const sync = (client, json) => client.call('/api/workspace/sync', { method: 'PUT', json })

test('issued numbers have the right shape and sit above every number the workspace holds', async () => {
  const { client } = await register()
  const ws = (await workspace(client)).store
  for (const [kind, shape, held] of [['job', JOB_ID, ws.jobs], ['record', RECORD_ID, ws.records], ['finding', FINDING_ID, ws.findings]]) {
    const r = await reserve(client, kind, 2)
    assert.equal(r.status, 200, JSON.stringify(r.data))
    assert.equal(r.data.ids.length, 2)
    for (const id of r.data.ids) assert.match(id, shape)
    const top = Math.max(0, ...held.map(x => idNumber(x.id)))
    assert.ok(r.data.ids.every(id => idNumber(id) > top), `${kind}: ${r.data.ids} vs held top ${top}`)
  }
})

test('two tabs asking at the same moment never get the same number', async () => {
  const { client } = await register()
  const answers = await Promise.all(Array.from({ length: 6 }, () => reserve(client, 'record', 3)))
  for (const a of answers) assert.equal(a.status, 200, JSON.stringify(a.data))
  const ids = answers.flatMap(a => a.data.ids)
  assert.equal(new Set(ids).size, 18, ids.join(','))
})

test('a deleted number is never issued again', async () => {
  const { client } = await register()
  const [id] = (await reserve(client, 'record', 1)).data.ids
  const ws = (await workspace(client)).store
  assert.equal((await sync(client, { records: { create: [{ id, jobId: ws.jobs[0].id, name: 'Fictional', type: 'Photographs', date: '02 Jan 2026', size: '1 KB', status: 'Needs review' }] } })).status, 200)
  assert.equal((await sync(client, { records: { remove: [id] } })).status, 200)
  const [next] = (await reserve(client, 'record', 1)).data.ids
  assert.ok(idNumber(next) > idNumber(id), `${next} after deleted ${id}`)
})

test('each business has its own counter', async () => {
  const a = await register(), b = await register()
  const fromA = (await reserve(a.client, 'finding', 5)).data.ids
  const fromB = (await reserve(b.client, 'finding', 1)).data.ids
  assert.ok(idNumber(fromB[0]) < idNumber(fromA[4]), 'business A asking does not move business B')
})

test('a bad request is refused and issues nothing', async () => {
  const { client } = await register()
  for (const body of [{ kind: 'record', count: 0 }, { kind: 'record', count: 101 }, { kind: 'user', count: 1 }, { kind: 'record' }]) {
    const r = await client.call('/api/workspace/ids', { method: 'POST', json: body })
    assert.equal(r.status, 422, JSON.stringify([body, r.data]))
  }
  const first = (await reserve(client, 'record', 1)).data.ids[0]
  const ws = (await workspace(client)).store
  assert.equal(idNumber(first), Math.max(0, ...ws.records.map(x => idNumber(x.id))) + 1, 'refused requests used no numbers')
})

test('signed out: no numbers', async () => {
  const r = await reserve(new Client(), 'record', 1)
  assert.equal(r.status, 401)
})
