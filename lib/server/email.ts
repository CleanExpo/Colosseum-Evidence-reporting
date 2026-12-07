import 'server-only'
import { env } from '@/lib/server/env'
import { log } from '@/lib/server/log'

// Sends transactional email through Resend (https://resend.com). Without RESEND_API_KEY the email is
// written to the server log instead, so password resets still work while developing.
export async function sendEmail(message: { to: string; subject: string; html: string; text: string }) {
  const { RESEND_API_KEY, EMAIL_FROM, NODE_ENV } = env()
  if (!RESEND_API_KEY) {
    if (NODE_ENV === 'production') log.warn('Email not sent: RESEND_API_KEY is not set', { subject: message.subject })
    else console.log(`\n──── Email (not sent, no RESEND_API_KEY) ────\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n─────────────────────────────────────────────\n`)
    return { sent: false as const }
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: EMAIL_FROM, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) {
    log.error('Email send failed', { status: res.status, detail: (await res.text().catch(() => '')).slice(0, 300), subject: message.subject })
    return { sent: false as const }
  }
  return { sent: true as const }
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// Plain, table-free layout that renders well in Gmail, Outlook and Apple Mail.
export function resetPasswordEmail(name: string, link: string) {
  const first = name.split(' ')[0] || 'there'
  return {
    subject: 'Reset your Colosseum password',
    text: `Hi ${first},\n\nSomeone (hopefully you) asked to reset the password for your Colosseum account.\n\nReset it here (the link works once and expires in 1 hour):\n${link}\n\nIf you didn't ask for this, you can ignore this email. Your password won't change.\n\nColosseum`,
    html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#0f172a">
  <p style="font-size:18px;font-weight:600;margin:0 0 20px">Colosseum</p>
  <p style="font-size:15px;line-height:1.6;margin:0 0 12px">Hi ${esc(first)},</p>
  <p style="font-size:15px;line-height:1.6;margin:0 0 24px">Someone (hopefully you) asked to reset the password for your Colosseum account.</p>
  <p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">Reset password</a></p>
  <p style="font-size:13px;line-height:1.6;color:#475569;margin:0 0 8px">The link works once and expires in 1 hour.</p>
  <p style="font-size:13px;line-height:1.6;color:#475569;margin:0">If you didn't ask for this, ignore this email. Your password won't change.</p>
</div>`,
  }
}
