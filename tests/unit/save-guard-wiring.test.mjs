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
  assert.match(hook, /renames: addRenames\(st\.renames, out\.jobs, out\.findings, out\.records\)/)
})

test('the open job editor saves onto the renumbered job', () => {
  assert.match(src, /onCreate=\{j => \{ const id = resolveId\(renames\.jobs, j\.id\); update\(s => \(\{ jobs: s\.jobs\.map\(item => item\.id === id \? \{ \.\.\.j, id \} : item\) \}\)\)/)
})

test('only a save from this tab confirms a job number', () => {
  assert.match(hook, /synced\.current = now\n\s+setConfirmed\(c => \(\{ jobs: new Set\(now\.jobs\.map\(j => j\.id\)\)/)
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

// Verdict round 2 (Codex, 7877612): records were still upserted and an upload could fill or remove another tab's row.
const content = src.slice(src.indexOf('const contentOf = '), src.indexOf('type Content = '))
const uploads = src.slice(src.indexOf('const pendingUploads = useRef'), src.indexOf('const recordExport = '))

test('records are sent as create and update, never as an upsert', () => {
  assert.match(src, /records = ownedSet\(prev\.records, now\.records\)/)
  assert.doesNotMatch(src, /records = diffSet\(/)
})

test('a record waiting for its file is still saved, so the save (not the upload) creates its row', () => {
  assert.doesNotMatch(content, /blob:/, 'records with a local file link must not be held back from the save')
  assert.match(content, /records: s\.records\.map\(\(\{ fileUrl, \.\.\.r \}\) => r\)/)
})

test('a 409 renumbers records this tab never saved and remembers where they went', () => {
  assert.match(src, /records: new Set\(synced\.current\.records\.map/)
  assert.match(src, /addRenames\(st\.renames, out\.jobs, out\.findings, out\.records\)/)
  assert.match(src, /setConfirmed\(c => \(\{ jobs: new Set\(now\.jobs\.map\(j => j\.id\)\), records: new Set\(now\.records\.map\(r => r\.id\)\), keys: /)
})

test('an upload names only its confirmed record number', () => {
  assert.match(uploads, /ready\.forEach\(async \(\{ rec, file, jobRef, ref[,} ]/)
  assert.match(uploads, /form\.append\('ref', ref\)/)
  assert.doesNotMatch(uploads, /form\.append\('ref', rec\.id\)/)
})

test('an open record follows its record after a renumber', () => {
  assert.match(src, /records\.find\(r => r\.id === resolveId\(renames\.records, selectedRecordId\)\)/)
})

// Verdict round 3 (Codex, 8b1e741): a lost upload reply must never delete the record or its stored file.
const uploadsNow = src.slice(src.indexOf('const pendingUploads = useRef'), src.indexOf('const recordExport = '))

test('an upload error never removes the record', () => {
  assert.doesNotMatch(uploadsNow, /records: st\.records\.filter\(/, 'no upload path may drop a record')
  assert.match(uploadsNow, /uploadOutcome\(e\) === 'stored'/)
})

test('an unconfirmed upload keeps its file for a retry, and the evidence screen offers the retry', () => {
  assert.match(uploadsNow, /setFailedUploads\(/)
  assert.match(src, /pendingUploads\.current\.push\(\.\.\.failedUploads\)/)
  assert.match(src, /<EvidenceView[^>]*unconfirmed=\{failedUploads\.length\}[^>]*onRetry=\{retryUploads\}/)
})

// Verdict round 4 (Codex, b9757ae): numbers are never reused, and a delete cancels the record's upload.
test('new records take numbers from the tab high-water mark', () => {
  assert.match(src, /nextRecordIds\(accountStore\.recordHigh\.current, /)
  assert.doesNotMatch(src, /let n = Math\.max\(0, \.\.\.records\.map/)
})

test('a 409 renumber starts above the tab high-water mark', () => {
  assert.match(src, /renumberTakenWithMap\(st\.store, saved, held, \{ records: recordHigh\.current \}\)/)
})

test('deleting a record cancels its queued and failed uploads', () => {
  assert.match(src, /pendingUploads\.current = dropUploadsFor\(pendingUploads\.current, renames, /)
  assert.match(src, /setFailedUploads\(f => dropUploadsFor\(f, renames, /)
})

// Verdict round 5 (Codex, 2a20783): uploads carry the server-made key that this tab's save returned.
test('the save keeps the upload keys the server returns', () => {
  assert.match(src, /uploadKeys\?: \{ \[ref: string\]: string \}/)
  assert.match(src, /keys: new Map\(\[\.\.\.c\.keys, \.\.\.Object\.entries\(keys\)\]\)/)
})

test('every upload sends its record key', () => {
  assert.match(src, /ready\.forEach\(async \(\{ rec, file, jobRef, ref, key,/)
  assert.match(src, /form\.append\('key', key\)/)
})
