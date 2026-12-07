// Health check for uptime monitors and load balancers. Never returns secrets.
import { NextResponse } from 'next/server'
import { db } from '@/lib/server/db'
import { env, features } from '@/lib/server/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const started = Date.now()

export async function GET() {
  const checks: { config: 'ok' | 'fail'; database?: 'ok' | 'fail'; databaseMs?: number } = { config: 'ok' }
  let configured = true
  try { env() } catch { configured = false }
  checks.config = configured ? 'ok' : 'fail'
  if (configured) {
    const t = performance.now()
    try { await db.$queryRaw`SELECT 1`; checks.database = 'ok' } catch { checks.database = 'fail' }
    checks.databaseMs = Math.round(performance.now() - t)
  }
  const healthy = checks.config === 'ok' && checks.database === 'ok'
  return NextResponse.json({
    status: healthy ? 'ok' : 'degraded',
    version: process.env.npm_package_version ?? null,
    uptimeSeconds: Math.round((Date.now() - started) / 1000),
    checks,
    features: configured ? features() : null,
  }, { status: healthy ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
}
