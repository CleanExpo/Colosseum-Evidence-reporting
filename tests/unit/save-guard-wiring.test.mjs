// UNI-3904: the repo has no React screen-test tool, so this test reads the app source and fails if the save
// guard is unwired. It is a source check, not a browser run; the guard's behaviour is tested in save-guard.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../components/colosseum-app.tsx', import.meta.url), 'utf8')
const hook = src.slice(src.indexOf('function useAccountStore('), src.indexOf('return { store, update, reset: () => undefined, ready: true, saveState, renames }'))

test('saves go through the one-at-a-time flusher', () => {
  assert.match(hook, /serialFlusher\(async \(\) => \{/)
  assert.match(hook, /contentOf\(latest\.current\)/, 'a save must read the latest state, not a snapshot passed in')
})

test('a 409 decides what is saved from what this tab really saved', () => {
  assert.match(hook, /new Set\(synced\.current\.jobs\.map/)
  assert.match(hook, /new Set\(synced\.current\.findings\.map/)
  assert.doesNotMatch(hook, /new Set\(prev\.(jobs|findings)\.map/)
})

test('the store and its renumbering record change in one update', () => {
  assert.match(hook, /renames: addRenames\(st\.renames, out\.jobs, out\.findings\)/)
})

test('the open job editor saves onto the renumbered job', () => {
  assert.match(src, /onCreate=\{j => \{ const id = resolveId\(renames\.jobs, j\.id\); update\(s => \(\{ jobs: s\.jobs\.map\(item => item\.id === id \? \{ \.\.\.j, id \} : item\) \}\)\)/)
})

test('only a save from this tab confirms a job number', () => {
  assert.match(hook, /synced\.current = now\n\s+setConfirmed\(new Set\(now\.jobs\.map\(j => j\.id\)\)\)/)
})

test('an upload names only a confirmed job number', () => {
  assert.match(src, /splitUploads\(pendingUploads\.current, accountStore\.confirmed, renames\)/)
  assert.match(src, /form\.append\('jobRef', jobRef\)/)
  assert.doesNotMatch(src, /form\.append\('jobRef', rec\.jobId\)/)
})

test('an export names only a confirmed job number', () => {
  assert.match(src, /const jobRef = jobRefFor\(selectedJob\.id\)\n\s+if \(!jobRef\) \{/)
  assert.match(src, /'\/api\/reports\/export', \{ method: 'POST', body: JSON\.stringify\(\{ jobRef, mode \}\) \}/)
})

test('an AI draft names only a confirmed job number and keeps its screen through a renumbering', () => {
  assert.match(src, /const ref = jobRef\(\)\n\s+if \(!ref\) \{/)
  assert.match(src, /toDraftRequest\(\{ \.\.\.job, id: ref \}, records, findings, profile\.organization\)/)
  assert.match(src, /<ReportView key=\{originOf\(renames\.jobs, selectedJob\.id\)\} jobRef=\{\(\) => jobRefFor\(selectedJob\.id\)\}/)
})

test('the open finding editor saves onto the renumbered finding and keeps its draft', () => {
  assert.match(src, /<FindingsView key=\{originOf\(renames\.jobs, selectedJob\.id\)\} resolveFinding=\{id => resolveId\(renames\.findings, id\)\} resolveJob=\{id => resolveId\(renames\.jobs, id\)\}/)
  assert.match(src, /id: editingFinding \? resolveFinding\(draft\.id\) : draft\.id, jobId: resolveJob\(draft\.jobId\)/)
})
