// The line-ending check must fail on a CRLF or mixed text file, skip -text files, and refuse output it cannot read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findBadLineEndings } from '../../scripts/unite/check-line-endings.mjs'

const row = (i, w, attr, path) => `${i.padEnd(8)}${w.padEnd(8)}${attr.padEnd(22)}\t${path}`

test('LF text files pass', () => {
  const out = [row('i/lf', 'w/lf', 'attr/text=auto', 'lib/a.ts'), row('i/none', 'w/none', 'attr/', 'empty.txt')].join('\n')
  assert.deepEqual(findBadLineEndings(out), [])
})
test('a CRLF or mixed text file fails, with its path', () => {
  const out = [row('i/crlf', 'w/crlf', 'attr/', 'lib/server/env.ts'), row('i/mixed', 'w/mixed', 'attr/', 'README.md'), row('i/lf', 'w/lf', 'attr/', 'ok.ts')].join('\n')
  assert.deepEqual(findBadLineEndings(out), ['i/crlf lib/server/env.ts', 'i/mixed README.md'])
})
test('files marked -text are exempt', () => {
  assert.deepEqual(findBadLineEndings(row('i/crlf', 'w/crlf', 'attr/-text', '.claude/done/ACTIVE.json')), [])
})
test('paths with spaces are kept whole', () => {
  assert.deepEqual(findBadLineEndings(row('i/crlf', 'w/crlf', 'attr/', 'docs/a b.md')), ['i/crlf docs/a b.md'])
})
test('a line it cannot read is an error, not a pass', () => {
  assert.throws(() => findBadLineEndings('garbage without a tab'), /unexpected/)
})
