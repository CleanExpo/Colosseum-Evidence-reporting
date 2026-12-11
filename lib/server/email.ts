import 'server-only'
import { env } from '@/lib/server/env'
import { log } from '@/lib/server/log'
import { sendMail } from '@/lib/server/mailtrap'

// Sends transactional email through Mailtrap (lib/server/mailtrap.ts). Without MAILTRAP_API_TOKEN and MAIL_FROM the
// email is not sent: development prints it in the terminal, production logs a warning (no secrets), so password
// resets never fail the request and never reveal whether an address has an account.
export async function sendEmail(message: { to: string; subject: string; html: string; text: string }) {
  const e = env()
  return sendMail(message, {
    token: e.MAILTRAP_API_TOKEN, from: e.MAIL_FROM, sandboxId: e.MAILTRAP_SANDBOX_ID, apiBase: e.MAILTRAP_API_BASE,
    nodeEnv: e.NODE_ENV, log, print: t => console.log(t),
  })
}

// Templates live in email-templates.ts so tests can load them without the server-only runtime.
export { resetPasswordEmail } from '@/lib/server/email-templates'
