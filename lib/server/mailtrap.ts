// Mailtrap Email Sending API client. Pure: no imports, so unit tests run it with a fake fetch.
// Docs: https://docs.mailtrap.io/developers/email-sending/transactional (live: POST {base}/api/send)
//       https://docs.mailtrap.io/developers/email-sandbox/send-test-emails (sandbox: POST {base}/api/send/{sandbox_id})
// Auth: "Authorization: Bearer <token>". Body: { from:{email,name}, to:[{email}], subject, text, html }.
// Errors: { success:false, errors:[...] } with HTTP 400/401/403/429/500.

export const LIVE_BASE = 'https://send.api.mailtrap.io'
export const SANDBOX_BASE = 'https://sandbox.api.mailtrap.io'

// Any email that mentions a report must carry this wording (founder rule: evidence reports are neutral).
export const NEUTRAL_REPORT_NOTE = 'This is a neutral evidence report, not a final report and not a health, clearance or compliance finding.'

export type Message = { to: string; subject: string; html: string; text: string }
export type MailLog = { warn: (msg: string, meta?: Record<string, unknown>) => void; error: (msg: string, meta?: Record<string, unknown>) => void }
export type MailOptions = {
  token?: string
  from?: string          // "Name <addr@example.com>" or "addr@example.com"
  sandboxId?: string     // set to use the Mailtrap sandbox (testing inbox) instead of live sending
  apiBase?: string       // override of the API host (tests, EU region)
  nodeEnv?: string
  fetch?: typeof fetch
  log: MailLog
  print?: (text: string) => void   // dev-only: shows the email in the terminal when unconfigured
}
export type SendResult = { sent: boolean }

export function parseFrom(from: string): { email: string; name?: string } | null {
  const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^<>\s@]+@[^<>\s@]+)>\s*$/.exec(from)
  if (m) return m[1]?.trim() ? { email: m[2], name: m[1].trim() } : { email: m[2] }
  return /^[^<>\s@]+@[^<>\s@]+$/.test(from.trim()) ? { email: from.trim() } : null
}

export function reportWordingProblem(m: Pick<Message, 'text' | 'html'>): string | null {
  for (const [part, body] of [['text', m.text], ['html', m.html]] as const) {
    if (/\breports?\b/i.test(body) && !body.includes(NEUTRAL_REPORT_NOTE)) return `${part} mentions a report without the neutral evidence report wording`
  }
  return null
}

export function mailEndpoint(o: Pick<MailOptions, 'sandboxId' | 'apiBase'>): string {
  const base = (o.apiBase || (o.sandboxId ? SANDBOX_BASE : LIVE_BASE)).replace(/\/+$/, '')
  return `${base}/api/send${o.sandboxId ? `/${encodeURIComponent(o.sandboxId)}` : ''}`
}

export async function sendMail(message: Message, o: MailOptions): Promise<SendResult> {
  const from = o.from ? parseFrom(o.from) : null
  if (!o.token || !from) {
    const why = !o.token ? 'MAILTRAP_API_TOKEN is not set' : 'MAIL_FROM is not set or not valid'
    if (o.nodeEnv === 'production') o.log.warn(`Email not sent: ${why}`, { subject: message.subject })
    else o.print?.(`\n──── Email (not sent, ${why}) ────\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n─────────────────────────────────────────────\n`)
    return { sent: false }
  }
  const problem = reportWordingProblem(message)
  if (problem) { o.log.error('Email not sent: wording rule', { subject: message.subject, problem }); return { sent: false } }

  const scrub = (s: string) => s.split(o.token!).join('[redacted]')
  try {
    const res = await (o.fetch ?? fetch)(mailEndpoint(o), {
      method: 'POST',
      headers: { Authorization: `Bearer ${o.token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ from, to: [{ email: message.to }], subject: message.subject, text: message.text, html: message.html }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      o.log.error('Email send failed', { status: res.status, detail: scrub((await res.text().catch(() => '')).slice(0, 300)), subject: message.subject })
      return { sent: false }
    }
    return { sent: true }
  } catch (e) {
    o.log.error('Email send failed', { detail: scrub(e instanceof Error ? `${e.name}: ${e.message}` : 'unknown error'), subject: message.subject })
    return { sent: false }
  }
}
