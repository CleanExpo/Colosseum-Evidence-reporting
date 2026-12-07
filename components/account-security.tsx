'use client'

// Signed-in account controls: change password, recent activity, close account.
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Eye, EyeOff, History, KeyRound, Loader2, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from '@/components/toast'

async function send(path: string, method: string, body?: unknown) {
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

const ACTIONS: Record<string, string> = {
  'auth.register': 'Account created',
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in attempt',
  'auth.logout': 'Signed out',
  'auth.logout_everywhere': 'Signed out of every device',
  'auth.password_reset_requested': 'Password reset requested',
  'auth.password_reset': 'Password reset by email link',
  'account.profile_updated': 'Profile updated',
  'account.password_changed': 'Password changed',
  'file.uploaded': 'File uploaded',
  'report.exported': 'Report exported',
  'report.ai_drafted': 'AI report draft created',
  'billing.checkout_started': 'Checkout started',
  'billing.paid': 'Payment received',
  'billing.refunded': 'Payment refunded',
  'billing.addon_cancelled': 'Add-on cancelled',
}
const WARN = new Set(['auth.login_failed', 'auth.password_reset_requested', 'billing.refunded'])

type Event = { id: string; action: string; createdAt: string; ip: string | null; meta: Record<string, unknown>; user: { name: string; email: string } | null }

function detail(e: Event) {
  const m = e.meta ?? {}
  if (e.action === 'file.uploaded' && m.name) return String(m.name)
  if (e.action === 'report.exported') return `${m.mode === 'professional' ? 'Professional' : 'Free draft'} · ${m.jobRef ?? ''}`
  if (e.action === 'report.ai_drafted' && m.jobRef) return String(m.jobRef)
  if ((e.action === 'billing.paid' || e.action === 'billing.refunded') && typeof m.amountCents === 'number') return `A$${(m.amountCents / 100).toFixed(2)}`
  if (e.action === 'auth.login_failed') return 'Wrong password entered'
  return ''
}

const when = (iso: string) => {
  const d = new Date(iso); const mins = Math.round((Date.now() - d.getTime()) / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`
  return d.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

function ChangePassword() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form, string>>>({})
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => { setForm({ ...form, [k]: e.target.value }); setErrors({ ...errors, [k]: undefined }) }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const problems: typeof errors = {}
    if (!form.current) problems.current = 'Enter your current password'
    if (form.next.length < 8) problems.next = 'Use at least 8 characters'
    else if (form.next === form.current) problems.next = 'Pick a different password'
    if (form.confirm !== form.next) problems.confirm = 'Passwords don’t match'
    setErrors(problems)
    if (Object.keys(problems).length) { toast.error('Check the highlighted fields', { description: Object.values(problems)[0], id: 'pw' }); return }
    setBusy(true)
    const { ok, data } = await send('/api/account', 'POST', { currentPassword: form.current, newPassword: form.next }).catch(() => ({ ok: false, status: 0, data: { error: 'Check your connection and try again.' } }))
    setBusy(false)
    if (!ok) {
      if (data.code === 'wrong_password') setErrors({ current: 'That’s not your current password' })
      if (data.code === 'weak_password' || data.code === 'same_password') setErrors({ next: data.error })
      toast.error(data.code === 'wrong_password' ? 'Current password is wrong' : data.code === 'weak_password' ? 'Choose a stronger password' : 'Couldn’t change your password', { description: data.code === 'wrong_password' ? undefined : data.error, id: 'pw' })
      return
    }
    setForm({ current: '', next: '', confirm: '' })
    toast.success('Password changed', { description: 'Other devices have been signed out. You’re still signed in here.', id: 'pw' })
  }

  const input = (k: keyof typeof form, label: string, auto: string) => <label>{label}
    <input type={show ? 'text' : 'password'} name={`pw-${k}`} autoComplete={auto} value={form[k]} onChange={set(k)} aria-invalid={errors[k] ? true : undefined} />
    {errors[k] && <span className="acct-err">{errors[k]}</span>}
  </label>

  return <form className="panel settings-panel acct-panel" onSubmit={submit} noValidate>
    <div className="acct-head"><span className="acct-ic"><KeyRound size={16} /></span><div><h2>Password</h2><p>Changing it signs out every other device.</p></div></div>
    {input('current', 'Current password', 'current-password')}
    {input('next', 'New password', 'new-password')}
    {input('confirm', 'Confirm new password', 'new-password')}
    <div className="acct-actions">
      <button type="button" className="button-secondary" onClick={() => setShow(!show)}>{show ? <EyeOff size={14} /> : <Eye size={14} />}{show ? 'Hide' : 'Show'}</button>
      <button className="button-primary" disabled={busy}>{busy ? <><Loader2 size={14} className="spin" />Saving…</> : 'Change password'}</button>
    </div>
  </form>
}

function ActivityLog() {
  const [events, setEvents] = useState<Event[] | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(async () => {
    setFailed(false)
    const { ok, data } = await send('/api/account/activity?limit=25', 'GET').catch(() => ({ ok: false, status: 0, data: {} }))
    if (ok) setEvents(data.events); else setFailed(true)
  }, [])
  useEffect(() => { load() }, [load])

  return <div className="panel settings-panel acct-panel acct-activity">
    <div className="acct-head"><span className="acct-ic"><History size={16} /></span><div><h2>Recent activity</h2><p>Sign-ins, uploads, exports and payments in this workspace.</p></div>
      <button className="button-secondary acct-refresh" onClick={load} aria-label="Refresh activity"><RefreshCw size={14} /></button></div>
    {failed ? <p className="acct-empty">Couldn’t load activity. <button className="auth-linkbtn" onClick={load}>Try again</button></p>
      : !events ? <p className="acct-empty"><Loader2 size={14} className="spin" /> Loading…</p>
      : !events.length ? <p className="acct-empty">Nothing yet.</p>
      : <ol className="acct-list">{events.map(e => <li key={e.id} className={WARN.has(e.action) ? 'warn' : ''}>
          <span className="acct-dot" />
          <span className="acct-what"><strong>{ACTIONS[e.action] ?? e.action}</strong><small>{[detail(e), e.user?.name, e.ip && e.ip !== 'local' ? e.ip : ''].filter(Boolean).join(' · ')}</small></span>
          <time dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString('en-AU')}>{when(e.createdAt)}</time>
        </li>)}</ol>}
  </div>
}

function DeleteAccount() {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = confirm === 'DELETE' && password.length > 0

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    const { ok, data } = await send('/api/account', 'DELETE', { password, confirm }).catch(() => ({ ok: false, status: 0, data: { error: 'Check your connection and try again.' } }))
    if (!ok) {
      setBusy(false)
      toast.error(data.code === 'wrong_password' ? 'Password is wrong' : data.code === 'last_owner' ? 'Transfer ownership first' : 'Couldn’t close your account', { description: data.code === 'wrong_password' ? undefined : data.error, id: 'delete' })
      return
    }
    toast.flash({ tone: 'success', title: 'Account closed', description: 'Your workspace and its files have been deleted.' })
    window.location.assign('/')
  }

  return <div className="panel settings-panel acct-panel acct-danger">
    <div className="acct-head"><span className="acct-ic danger"><AlertTriangle size={16} /></span><div><h2>Close account</h2><p>Deletes your account and, if you’re the only user, the whole workspace: jobs, records, files, reports and credit balance. This can’t be undone.</p></div></div>
    {!open ? <div className="acct-actions"><button className="button-secondary acct-danger-btn" onClick={() => setOpen(true)}><Trash2 size={14} />Close my account</button></div>
      : <form onSubmit={submit} noValidate>
        <label>Your password<input type="password" name="delete-password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        <label>Type DELETE to confirm<input name="delete-confirm" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="DELETE" autoCapitalize="characters" /></label>
        <div className="acct-actions">
          <button type="button" className="button-secondary" onClick={() => { setOpen(false); setPassword(''); setConfirm('') }}>Cancel</button>
          <button className="button-primary danger" disabled={!ready || busy}>{busy ? <><Loader2 size={14} className="spin" />Closing…</> : 'Permanently close account'}</button>
        </div>
      </form>}
  </div>
}

export function AccountSecurity() {
  return <div className="acct-grid">
    <ChangePassword />
    <ActivityLog />
    <DeleteAccount />
  </div>
}
