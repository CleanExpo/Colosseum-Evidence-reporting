// JWT helpers that run anywhere (Node and the proxy). No database access here.
import { SignJWT, jwtVerify } from 'jose'

export const SESSION_COOKIE = 'colosseum_session'
// Session length in days (SESSION_DAYS in .env, 1 to 90, default 7).
export const SESSION_DAYS = (() => { const n = Number(process.env.SESSION_DAYS); return Number.isInteger(n) && n >= 1 && n <= 90 ? n : 7 })()

export type SessionClaims = { sub: string; org: string; ver: number }

function secret() {
  const value = process.env.JWT_SECRET
  if (!value || value.length < 32) throw new Error('JWT_SECRET must be set and at least 32 characters')
  return new TextEncoder().encode(value)
}

export async function signSession(claims: SessionClaims) {
  return new SignJWT({ org: claims.org, ver: claims.ver })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setIssuer('colosseum')
    .setAudience('colosseum-app')
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret())
}

export async function verifySession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret(), { issuer: 'colosseum', audience: 'colosseum-app', algorithms: ['HS256'] })
    if (typeof payload.sub !== 'string' || typeof payload.org !== 'string' || typeof payload.ver !== 'number') return null
    return { sub: payload.sub, org: payload.org, ver: payload.ver }
  } catch {
    return null
  }
}
