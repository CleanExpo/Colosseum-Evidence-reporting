import 'server-only'
import { db } from '@/lib/server/db'
import { clientIp } from '@/lib/server/http'
import { log } from '@/lib/server/log'

export type AuditAction =
  | 'auth.register' | 'auth.login' | 'auth.login_failed' | 'auth.logout' | 'auth.logout_everywhere'
  | 'auth.password_reset_requested' | 'auth.password_reset'
  | 'account.profile_updated' | 'account.password_changed' | 'account.deleted'
  | 'file.uploaded' | 'report.exported' | 'report.ai_drafted'
  | 'billing.checkout_started' | 'billing.paid' | 'billing.refunded' | 'billing.addon_cancelled'

// Best effort: an audit write never breaks the request it describes.
export async function audit(action: AuditAction, opts: { request?: Request; organisationId?: string | null; userId?: string | null; meta?: Record<string, unknown> } = {}) {
  try {
    await db.auditEvent.create({
      data: {
        action,
        organisationId: opts.organisationId ?? null,
        userId: opts.userId ?? null,
        ip: opts.request ? clientIp(opts.request).slice(0, 64) : null,
        userAgent: opts.request?.headers.get('user-agent')?.slice(0, 300) ?? null,
        meta: (opts.meta ?? {}) as object,
      },
    })
  } catch (error) {
    log.warn('Audit write failed', { action, error })
  }
}
