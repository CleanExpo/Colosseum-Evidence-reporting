// Mailtrap Email Sending API client. Pure: no imports, so unit tests run it with a fake fetch.
// Docs: https://docs.mailtrap.io/developers/email-sending/transactional (live: POST {base}/api/send)
//       https://docs.mailtrap.io/developers/email-sandbox/send-test-emails (sandbox: POST {base}/api/send/{sandbox_id})
// Auth: "Authorization: Bearer <token>". Body: { from:{email,name}, to:[{email}], subject, text, html }.
// Errors: { success:false, errors:[...] } with HTTP 400/401/403/429/500.

export const LIVE_BASE = 'https://send.api.mailtrap.io'
export const SANDBOX_BASE = 'https://sandbox.api.mailtrap.io'

// Founder rule: every email says that Colosseum reports are neutral evidence reports. The sender adds this line to
// every email itself (withNeutralNote), so no template, HTML trick or person's name can produce an email without it.
// Worded so it is true in any email, including one that is not about a report (a password reset).
export const NEUTRAL_REPORT_NOTE = 'Every Colosseum report is a neutral evidence report. It is not a final report, and it is not a health, clearance or compliance finding.'
const NOTE_TEXT = NEUTRAL_REPORT_NOTE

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

// Adds the neutral line to both bodies. HTML comments are removed first: a comment left open by a template would
// otherwise hide the line. Templates are internal code (lib/server/email-templates.ts) and escape every user value.
export function withNeutralNote(m: Message): Message {
  const html = m.html.replace(/<!--[\s\S]*?(?:-->|$)/g, '')
  return {
    ...m,
    text: `${m.text}\n\n${NOTE_TEXT}\n`,
    html: `${html}\n<p style="font-size:12px;line-height:1.5;color:#475569;margin:24px 0 0">${NOTE_TEXT}</p>`,
  }
}

// Removes every copy of the token from a string, then shortens it. Shortening first could cut the token in two
// and leave its first part in the log.
export function redact(s: string, token: string, max = 300): string {
  return s.split(token).join('[redacted]').slice(0, max)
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
  const out = withNeutralNote(message)
  const token = o.token
  try {
    const res = await (o.fetch ?? fetch)(mailEndpoint(o), {
      method: 'POST',
      headers: { Authorization: `Bearer ${o.token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ from, to: [{ email: out.to }], subject: out.subject, text: out.text, html: out.html }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      o.log.error('Email send failed', { status: res.status, detail: redact(await res.text().catch(() => ''), token), subject: message.subject })
      return { sent: false }
    }
    return { sent: true }
  } catch (e) {
    o.log.error('Email send failed', { detail: redact(e instanceof Error ? `${e.name}: ${e.message}` : 'unknown error', token), subject: message.subject })
    return { sent: false }
  }
}
