// Founder ruling: AI runs on Claude; OpenAI is not the default. This reads the real server config with no
// AI_PROVIDER set and checks that it resolves to Anthropic.
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('with AI_PROVIDER unset or blank, the server config chooses Claude (anthropic)', async () => {
  for (const key of Object.keys(process.env)) if (/^(AI_PROVIDER|OPENAI_|ANTHROPIC_)/.test(key)) delete process.env[key]
  process.env.DATABASE_URL = 'postgresql://user:pass@127.0.0.1:5432/colosseum_test'
  process.env.NODE_ENV = 'test'
  process.env.JWT_SECRET = 'fictional-test-signing-value-0123456789abcdef' // gitleaks:allow (fictional test value)
  process.env.AI_PROVIDER = ''
  const { env } = await import('../../lib/server/env.ts')
  assert.equal(env().AI_PROVIDER, 'anthropic')
})
