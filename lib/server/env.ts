// Typed, validated server configuration. Read once, checked at startup (see instrumentation.ts).
// No 'server-only' import here so the startup hook and scripts can load it too. Never import it from client code.
import { z } from 'zod'
import { parseFrom } from './mailtrap'

// Treat `KEY=""` in .env the same as a missing key.
const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v)
const opt = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional())
const num = (fallback: number, min: number, max: number) => z.preprocess(blank, z.coerce.number().int().min(min).max(max).default(fallback))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // Database
  DATABASE_URL: z.preprocess(blank, z.string({ error: 'is required' }).regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// connection string')),

  // Auth
  JWT_SECRET: z.preprocess(blank, z.string({ error: 'is required' }).min(32, 'must be at least 32 characters (try: openssl rand -base64 48)')),
  SESSION_DAYS: num(7, 1, 90),

  // Public URL, used for Stripe return links and origin checks
  APP_URL: opt(z.url('must be a full URL like https://app.example.com.au')),

  // Stripe (optional: without it checkout shows a friendly "not set up" message)
  STRIPE_SECRET_KEY: opt(z.string().regex(/^(sk|rk)_(test|live)_/, 'must start with sk_test_, sk_live_, rk_test_ or rk_live_')),
  STRIPE_WEBHOOK_SECRET: opt(z.string().regex(/^whsec_/, 'must start with whsec_')),
  // Sales gate. Only Phill turns this on; anything other than 'true' keeps /api/billing/checkout closed.
  SALES_OPEN: z.preprocess(blank, z.enum(['true', 'false']).default('false')),

  // AI report drafting (optional: without a key for the chosen provider, drafts fall back to a template).
  // Claude on Anthropic API credits is the default. OpenAI is an explicit opt-in (AI_PROVIDER=openai).
  AI_PROVIDER: z.preprocess(blank, z.enum(['anthropic', 'openai']).default('anthropic')),
  ANTHROPIC_API_KEY: opt(z.string().min(1)),
  ANTHROPIC_TIMEOUT_MS: num(60_000, 5_000, 180_000),
  OPENAI_API_KEY: opt(z.string().min(1)),
  OPENAI_MODEL: z.preprocess(blank, z.string().default('gpt-6.2-sol')),
  OPENAI_BASE_URL: z.preprocess(blank, z.url().default('https://api.openai.com/v1')),
  OPENAI_TIMEOUT_MS: num(60_000, 5_000, 180_000),
  AI_DRAFTS_PER_HOUR: num(60, 1, 10_000),
  DEMO_AI_DRAFTS_PER_HOUR: num(5, 0, 1_000),

  // Email through Mailtrap (optional: without a token and sender, reset links are printed in the server log in dev)
  MAILTRAP_API_TOKEN: opt(z.string().min(1)),
  MAIL_FROM: opt(z.string().refine(v => parseFrom(v) !== null, 'must look like "Name <address@example.com>"')),
  MAILTRAP_SANDBOX_ID: opt(z.string().regex(/^\d+$/, 'must be the numeric Mailtrap sandbox (testing inbox) id')),
  MAILTRAP_API_BASE: opt(z.url()),

  // Uploads and logging
  UPLOAD_MAX_MB: num(10, 1, 50),
  LOG_LEVEL: z.preprocess(blank, z.enum(['debug', 'info', 'warn', 'error']).default('info')),
}).superRefine((v, ctx) => {
  if (v.NODE_ENV !== 'production') return
  if (!v.APP_URL) ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'is required in production' })
  else if (!v.APP_URL.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(v.APP_URL)) ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'must use https in production (http is fine for localhost only)' })
  if (v.MAILTRAP_API_BASE && !v.MAILTRAP_API_BASE.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(v.MAILTRAP_API_BASE.replace(/\/+$/, ''))) ctx.addIssue({ code: 'custom', path: ['MAILTRAP_API_BASE'], message: 'must use https in production (http is fine for localhost only), or the API token would travel unencrypted' })
  if (v.STRIPE_SECRET_KEY && !v.STRIPE_WEBHOOK_SECRET) ctx.addIssue({ code: 'custom', path: ['STRIPE_WEBHOOK_SECRET'], message: 'is required when STRIPE_SECRET_KEY is set, or payments never get credited' })
})

export type Env = z.infer<typeof schema>

export class EnvError extends Error {
  constructor(public problems: string[]) {
    super(`Invalid server configuration:\n${problems.map(p => `  - ${p}`).join('\n')}\nCopy .env.example to .env and fill in the missing values.`)
    this.name = 'EnvError'
  }
}

let cached: Env | null = null

export function env(): Env {
  if (cached) return cached
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) throw new EnvError(parsed.error.issues.map(i => `${i.path.join('.') || 'env'} ${i.message}`))
  cached = parsed.data
  return cached
}

export function features() {
  const e = env()
  return {
    payments: Boolean(e.STRIPE_SECRET_KEY),
    webhooks: Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET),
    stripeMode: e.STRIPE_SECRET_KEY ? (e.STRIPE_SECRET_KEY.includes('_live_') ? 'live' as const : 'test' as const) : null,
    ai: Boolean(e.AI_PROVIDER === 'openai' ? e.OPENAI_API_KEY : e.ANTHROPIC_API_KEY),
    email: Boolean(e.MAILTRAP_API_TOKEN && e.MAIL_FROM),
  }
}

// Safe to log: says what is configured, never the values.
export function envSummary() {
  const e = env()
  const f = features()
  return {
    nodeEnv: e.NODE_ENV,
    appUrl: e.APP_URL ?? '(from request)',
    database: e.DATABASE_URL.replace(/\/\/[^@]*@/, '//***@').replace(/\?.*$/, ''),
    payments: f.payments ? `stripe ${f.stripeMode}${f.webhooks ? '' : ' (no webhook secret)'}` : 'off',
    ai: f.ai ? (e.AI_PROVIDER === 'openai' ? `openai ${e.OPENAI_MODEL}` : 'anthropic claude-opus-5-5') : 'off (template drafts)',
    email: f.email ? `mailtrap ${e.MAILTRAP_SANDBOX_ID ? 'sandbox' : 'live'} (${e.MAIL_FROM})` : 'off (reset links go to the server log)',
    uploadMaxMb: e.UPLOAD_MAX_MB,
    logLevel: e.LOG_LEVEL,
  }
}
