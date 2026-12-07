import 'server-only'
import { cookies } from 'next/headers'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/server/db'
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession } from '@/lib/session-token'

const BCRYPT_COST = 12
export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST)
export const checkPassword = (password: string, hash: string) => bcrypt.compare(password, hash)
export const needsRehash = (hash: string) => { try { return bcrypt.getRounds(hash) < BCRYPT_COST } catch { return false } }

// A few cheap checks on top of the length rule. Returns a message to show, or null when the password is fine.
// The most common leaked passwords that are 8+ characters long. Keyboard runs and counting sequences are caught below too.
const COMMON = new Set(['password', 'password1', 'password12', 'password123', 'password!', 'passw0rd', 'p@ssw0rd', 'iloveyou', 'iloveyou1', 'sunshine', 'princess', 'football', 'baseball', 'welcome1', 'welcome123', 'letmein1', 'letmein123', 'trustno1', 'superman', 'starwars', 'whatever', 'computer', 'michelle', 'jennifer', 'master123', 'admin123', 'administrator', 'changeme', 'colosseum', 'colosseum1', 'abc12345', 'abcd1234', 'aa123456', 'qwerty12', 'qwerty123', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm1', '1q2w3e4r', '1qaz2wsx', 'q1w2e3r4', 'australia', 'australia1'])
const SEQUENCES = ['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm']
export function passwordProblem(password: string, about: { email?: string; name?: string } = {}) {
  const p = password.toLowerCase()
  if (password.length < 8) return 'Use at least 8 characters'
  if (COMMON.has(p) || /^(.)\1+$/.test(p) || SEQUENCES.some(seq => seq.includes(p))) return 'That password is too easy to guess. Try a short phrase instead.'
  const local = about.email?.split('@')[0]?.toLowerCase()
  if (local && local.length >= 4 && p.includes(local)) return 'Don’t use your email address in your password'
  return null
}

const cookieOptions = () => ({
  // Secure in production. Behind a proxy, make sure it forwards https so cookies stay secure.
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_DAYS * 24 * 60 * 60,
})

export async function startSession(user: { id: string; organisationId: string; tokenVersion: number }) {
  const token = await signSession({ sub: user.id, org: user.organisationId, ver: user.tokenVersion })
  const jar = await cookies()
  jar.set(SESSION_COOKIE, token, cookieOptions())
}

export async function endSession() {
  const jar = await cookies()
  jar.set(SESSION_COOKIE, '', { ...cookieOptions(), maxAge: 0 })
}

// The signed-in user, checked against the database so logout-everywhere and deleted accounts take effect at once.
export async function getSessionUser() {
  const jar = await cookies()
  const claims = await verifySession(jar.get(SESSION_COOKIE)?.value)
  if (!claims) return null
  const user = await db.user.findUnique({ where: { id: claims.sub }, select: { id: true, email: true, name: true, jobTitle: true, role: true, tokenVersion: true, organisationId: true } })
  if (!user || user.tokenVersion !== claims.ver || user.organisationId !== claims.org) return null
  return user
}

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
