'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Eye, EyeOff, Loader2, MailCheck, TriangleAlert } from 'lucide-react'
import { AuthShell } from '@/components/auth-form'
import { toast } from '@/components/toast'

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState('')
  const [invalid, setInvalid] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setInvalid('Enter a valid email address'); toast.error('Check your email address', { id: 'forgot' }); return }
    setBusy(true)
    try {
      const { ok, data } = await post('/api/auth/forgot-password', { email })
      if (!ok) { toast.error(data.code === 'rate_limited' ? 'Too many requests' : 'Couldn’t send the link', { description: data.error, id: 'forgot' }); return }
      setSentTo(email.trim())
      toast.success('Check your inbox', { description: 'If an account uses that email, a reset link is on its way.', id: 'forgot' })
    } catch {
      toast.error('Can’t reach the server', { description: 'Check your connection and try again.', id: 'forgot' })
    } finally { setBusy(false) }
  }

  return <AuthShell heading={<>Locked out? <em>Back in two minutes.</em></>}>
    {sentTo ? <div className="auth-card">
      <span className="auth-state-icon ok"><MailCheck size={22} /></span>
      <h1>Check your email</h1>
      <p className="auth-sub">If an account uses <strong>{sentTo}</strong>, we’ve sent a link to reset the password. It works once and expires in 1 hour.</p>
      <p className="auth-sub">Nothing arrived after a few minutes? Check spam, or <button type="button" className="auth-linkbtn" onClick={() => setSentTo('')}>try another email</button>.</p>
      <Link href="/login" className="auth-btn">Back to sign in<ArrowRight size={16} /></Link>
    </div> : <form className="auth-card" onSubmit={submit} noValidate>
      <h1>Reset your password</h1>
      <p className="auth-sub">Enter the email you signed up with and we’ll send you a link to choose a new password.</p>
      <label>Email<input name="email" type="email" autoComplete="email" autoFocus value={email} aria-invalid={invalid ? true : undefined} onChange={e => { setEmail(e.target.value); setInvalid('') }} placeholder="you@business.com.au" />{invalid && <span className="auth-field-err" aria-hidden="true">{invalid}</span>}</label>
      <button className="auth-btn" disabled={busy}>{busy ? <><Loader2 size={16} className="spin" />Sending link…</> : <>Send reset link<ArrowRight size={16} /></>}</button>
      <p className="auth-switch">Remembered it? <Link href="/login">Sign in</Link></p>
    </form>}
  </AuthShell>
}

export function ResetPasswordForm() {
  const [token, setToken] = useState<string | null>(null)
  const [state, setState] = useState<'checking' | 'ready' | 'invalid'>('checking')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token') ?? ''
    setToken(t)
    // Keep the token out of the address bar and browser history once it's read.
    window.history.replaceState(null, '', '/reset-password')
    if (!t) { setState('invalid'); return }
    fetch(`/api/auth/reset-password?token=${encodeURIComponent(t)}`).then(async res => {
      const data = await res.json().catch(() => ({}))
      if (res.ok) { setEmail(data.email ?? ''); setState('ready') } else setState('invalid')
    }).catch(() => setState('invalid'))
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || !token) return
    const problems: typeof errors = {}
    if (password.length < 8) problems.password = 'Use at least 8 characters'
    if (confirm !== password) problems.confirm = 'Passwords don’t match'
    setErrors(problems)
    if (Object.keys(problems).length) { toast.error('Check the highlighted fields', { description: Object.values(problems)[0], id: 'reset' }); return }
    setBusy(true)
    try {
      const { ok, data } = await post('/api/auth/reset-password', { token, password })
      if (!ok) {
        if (data.code === 'reset_link_invalid') { setState('invalid'); toast.error('This link no longer works', { description: data.error, id: 'reset' }); return }
        if (data.fields?.password || data.code === 'weak_password') setErrors({ password: data.fields?.password ?? data.error })
        toast.error(data.code === 'weak_password' ? 'Choose a stronger password' : 'Couldn’t reset your password', { description: data.error, id: 'reset' })
        return
      }
      toast.flash({ tone: 'success', title: 'Password updated', description: 'You’re signed in. Other devices have been signed out.' })
      window.location.assign('/dashboard')
    } catch {
      toast.error('Can’t reach the server', { description: 'Check your connection and try again.', id: 'reset' })
    } finally { setBusy(false) }
  }

  return <AuthShell heading={<>Choose a new password. <em>Then straight back to work.</em></>}>
    {state === 'checking' ? <div className="auth-card"><p className="auth-sub"><Loader2 size={16} className="spin" /> Checking your link…</p></div>
      : state === 'invalid' ? <div className="auth-card">
        <span className="auth-state-icon warn"><TriangleAlert size={22} /></span>
        <h1>This link doesn’t work any more</h1>
        <p className="auth-sub">Reset links work once and expire after 1 hour. Ask for a new one and use the latest email.</p>
        <Link href="/forgot-password" className="auth-btn">Send a new link<ArrowRight size={16} /></Link>
        <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>
      </div>
      : <form className="auth-card" onSubmit={submit} noValidate>
        <h1>Set a new password</h1>
        <p className="auth-sub">For {email || 'your account'}. You’ll be signed in straight after, and other devices will be signed out.</p>
        <label>New password
          <span className="auth-pass"><input name="password" type={show ? 'text' : 'password'} autoComplete="new-password" autoFocus value={password} aria-invalid={errors.password ? true : undefined} onChange={e => { setPassword(e.target.value); setErrors({ ...errors, password: undefined }) }} placeholder="At least 8 characters" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>
          {errors.password && <span className="auth-field-err" aria-hidden="true">{errors.password}</span>}
        </label>
        <label>Confirm new password<input name="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} aria-invalid={errors.confirm ? true : undefined} onChange={e => { setConfirm(e.target.value); setErrors({ ...errors, confirm: undefined }) }} />{errors.confirm && <span className="auth-field-err" aria-hidden="true">{errors.confirm}</span>}</label>
        <button className="auth-btn" disabled={busy}>{busy ? <><Loader2 size={16} className="spin" />Saving…</> : <>Save and sign in<ArrowRight size={16} /></>}</button>
      </form>}
  </AuthShell>
}
