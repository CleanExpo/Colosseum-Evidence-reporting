import 'server-only'
import { NextResponse } from 'next/server'
import type { ZodType } from 'zod'
import { getSessionUser, type SessionUser } from '@/lib/server/auth'
import { env } from '@/lib/server/env'
import { log } from '@/lib/server/log'

// Every API error has the same shape: { error, code, requestId }. `error` is safe to show to the user.
export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public headers?: Record<string, string>, public fields?: Record<string, string>) { super(message) }
}

export const fail = (status: number, message: string, code?: string, requestId?: string, headers?: Record<string, string>, fields?: Record<string, string>) =>
  NextResponse.json({ error: message, code: code ?? defaultCode(status), ...(fields ? { fields } : {}), ...(requestId ? { requestId } : {}) }, { status, headers })

function defaultCode(status: number) {
  return ({ 400: 'bad_request', 401: 'unauthenticated', 402: 'payment_required', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 415: 'unsupported_type', 422: 'validation', 429: 'rate_limited', 502: 'upstream_error', 503: 'unavailable' } as Record<number, string>)[status] ?? 'server_error'
}

// Mutating requests must come from our own pages. Cookies are SameSite=Lax as well.
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  const allowed = new Set([host])
  const appUrl = env().APP_URL
  if (appUrl) allowed.add(new URL(appUrl).host)
  try {
    if (!allowed.has(new URL(origin).host)) throw new HttpError(403, 'Cross-site request blocked', 'cross_site')
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(403, 'Bad origin', 'cross_site')
  }
}

export async function readJson<T>(request: Request, schema: ZodType<T>, maxBytes = 512 * 1024): Promise<T> {
  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > maxBytes) throw new HttpError(413, 'Request body is too large')
  let body: unknown
  try { body = await request.json() } catch { throw new HttpError(400, 'Invalid JSON body', 'invalid_json') }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    // `fields` maps each bad field to its first message, so forms can show it next to the input.
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) fields[issue.path.join('.') || 'body'] ??= issue.message
    const first = Object.values(fields)[0]
    const message = Object.keys(fields).length === 1 ? first : `${first} (and ${Object.keys(fields).length - 1} more)`
    throw new HttpError(422, message, 'validation', undefined, fields)
  }
  return parsed.data
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw new HttpError(401, 'Please sign in', 'unauthenticated')
  return user
}

export async function requireOwner(): Promise<SessionUser> {
  const user = await requireUser()
  if (user.role !== 'OWNER') throw new HttpError(403, 'Only the workspace owner can do that', 'owner_only')
  return user
}

// Fixed-window limiter, per server instance. Good enough to slow down guessing and abuse on a single
// instance. For several instances behind a load balancer, swap this for Redis or Upstash with the same signature.
const buckets = new Map<string, { count: number; reset: number }>()
let lastSweep = Date.now()
export function rateLimit(key: string, limit: number, windowMs: number) {
  if (limit <= 0) throw new HttpError(429, 'This action is turned off right now.', 'rate_limited')
  const now = Date.now()
  if (now - lastSweep > 60_000) { for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k); lastSweep = now }
  const bucket = buckets.get(key)
  if (!bucket || bucket.reset < now) { buckets.set(key, { count: 1, reset: now + windowMs }); return }
  bucket.count++
  if (bucket.count > limit) {
    const retry = Math.max(1, Math.ceil((bucket.reset - now) / 1000))
    throw new HttpError(429, `Too many attempts. Try again in ${retry > 90 ? `${Math.ceil(retry / 60)} minutes` : `${retry} seconds`}.`, 'rate_limited', { 'Retry-After': String(retry) })
  }
}

export const clientIp = (request: Request) => request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local'

export const requestIdOf = (request: Request) => {
  const incoming = request.headers.get('x-request-id')
  return incoming && /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID()
}

function toResponse(error: unknown, requestId: string, request: Request) {
  if (error instanceof HttpError) return fail(error.status, error.message, error.code, requestId, error.headers, error.fields)
  const e = error as { type?: string; message?: string; code?: string; name?: string }
  if (e?.name === 'EnvError') { log.error('Server misconfigured', { requestId, error }); return fail(503, 'The server is not configured yet. Check the .env file.', 'misconfigured', requestId) }
  if (e?.type?.startsWith('Stripe')) { log.error('Stripe error', { requestId, type: e.type, message: e.message }); return fail(502, `Payment provider error: ${e.message ?? 'unknown'}`, 'stripe_error', requestId) }
  if (typeof e?.code === 'string' && /^P20\d\d$/.test(e.code)) {
    if (e.code === 'P2002') return fail(409, 'That already exists', 'conflict', requestId)
    if (e.code === 'P2025') return fail(404, 'Not found', 'not_found', requestId)
  }
  if (typeof e?.code === 'string' && /^P10(0[1-2]|17)$/.test(e.code) || e?.name === 'PrismaClientInitializationError') {
    log.error('Database unreachable', { requestId, code: e.code })
    return fail(503, 'We can’t reach the database right now. Please try again in a moment.', 'database_unavailable', requestId, { 'Retry-After': '10' })
  }
  log.error('Unhandled API error', { requestId, method: request.method, path: new URL(request.url).pathname, error })
  return fail(500, 'Something went wrong on our side. Please try again.', 'server_error', requestId)
}

// Wraps a route handler: request id, consistent errors, timing log.
export function handle<A extends [Request, ...unknown[]]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    const request = args[0]
    const requestId = requestIdOf(request)
    const started = performance.now()
    let response: Response
    try { response = await fn(...args) } catch (error) { response = toResponse(error, requestId, request) }
    try { response.headers.set('x-request-id', requestId) } catch { /* immutable headers */ }
    const ms = Math.round(performance.now() - started)
    const fields = { requestId, method: request.method, path: new URL(request.url).pathname, status: response.status, ms }
    if (response.status >= 500) log.warn('request failed', fields)
    else log.debug('request', fields)
    return response
  }
}
