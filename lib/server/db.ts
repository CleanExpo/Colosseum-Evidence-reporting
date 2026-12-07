import 'server-only'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/lib/generated/prisma/client'
import { env } from '@/lib/server/env'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

// node-postgres treats sslmode=require as verify-full, which rejects managed databases
// (DigitalOcean, Supabase, Render) whose certificates are signed by their own CA.
// Set DATABASE_CA_CERT to that CA (PEM) to verify it; otherwise sslmode=require
// encrypts without verifying, the way libpq and Prisma's own CLI behave.
function poolConfig() {
  const url = new URL(env().DATABASE_URL)
  const mode = url.searchParams.get('sslmode')
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n').trim()
  if (!mode || mode === 'disable') return { connectionString: url.toString() }
  for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) url.searchParams.delete(key)
  const ssl = ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: mode === 'verify-full' || mode === 'verify-ca' }
  return { connectionString: url.toString(), ssl }
}

function createClient() {
  return new PrismaClient({ adapter: new PrismaPg(poolConfig()) })
}

// Created on first use, so importing this file never needs a database (for example during `next build`).
function client(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = createClient()
  return globalForPrisma.prisma
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const c = client()
    const value = Reflect.get(c, prop, c)
    return typeof value === 'function' ? value.bind(c) : value
  },
})
