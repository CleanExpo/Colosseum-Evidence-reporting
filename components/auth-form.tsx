'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Loader2, LockKeyhole } from 'lucide-react'
import { ColosseumLogo } from '@/components/brand'
import { toast } from '@/components/toast'
import { safeNext } from '@/lib/routes'

const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const register = mode === 'register'
  const [form, setForm] = useState({ name: '', email: '', password: '', organisation: '', jobTitle: '', state: 'QLD' })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof typeof form, string>>>({})
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [k]: e.target.value })
    if (errors[k]) setErrors({ ...errors, [k]: undefined })
  }

  // Same rules as the API, checked first so people get instant feedback.
  const validate = () => {
    const e: typeof errors = {}
    if (register && form.name.trim().length < 2) e.name = 'Enter your name'
    if (register && form.organisation.trim().length < 2) e.organisation = 'Enter your business name'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address'
    if (!form.password) e.password = 'Enter your password'
    else if (register && form.password.length < 8) e.password = 'Use at least 8 characters'
    return e
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    const problems = validate()
    setErrors(problems)
    if (Object.keys(problems).length) {
      toast.error('Check the highlighted fields', { description: Object.values(problems)[0], id: 'auth' })
      document.querySelector<HTMLInputElement>(`[name="${Object.keys(problems)[0]}"]`)?.focus()
      return
    }
    setBusy(true)
    toast.dismiss('auth')
    try {
      const body = register ? form : { email: form.email, password: form.password }
      const res = await fetch(`/api/auth/${register ? 'register' : 'login'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const fields: typeof errors = { ...(data.fields ?? {}) }
        if (data.code === 'weak_password') fields.password = data.error
        if (data.code === 'email_taken') fields.email = 'Already registered'
        if (data.code === 'bad_credentials') { fields.email = ' '; fields.password = ' ' }
        setErrors(fields)
        const titles: Record<string, string> = {
          email_taken: 'That email is already registered',
          bad_credentials: 'Email or password is incorrect',
          weak_password: 'Choose a stronger password',
          rate_limited: 'Too many attempts',
          validation: 'Check the highlighted fields',
          misconfigured: 'The server isn’t set up yet',
        }
        const description = data.code === 'email_taken' ? 'Sign in instead, or use a different email.' : data.code === 'bad_credentials' ? 'Check for typos and try again.' : data.error
        toast.error(titles[data.code] ?? (register ? 'Couldn’t create your account' : 'Couldn’t sign you in'), { description, id: 'auth' })
        setBusy(false)
        return
      }
      const first = (data.user?.name ?? '').split(' ')[0]
      toast.flash(register
        ? { tone: 'success', title: `Welcome to Colosseum${first ? `, ${first}` : ''}`, description: 'Your workspace is ready with a sample job to explore.' }
        : { tone: 'success', title: `Welcome back${first ? `, ${first}` : ''}`, description: 'You’re signed in.' })
      toast.success(register ? 'Account created' : 'Signed in', { description: 'Taking you to your dashboard…', id: 'auth' })
      window.location.assign(safeNext(new URLSearchParams(window.location.search).get('next')))
    } catch {
      toast.error('Can’t reach the server', { description: 'Check your connection and try again.', id: 'auth' })
      setBusy(false)
    }
  }

  const err = (k: keyof typeof form) => errors[k]?.trim() ? <span className="auth-field-err" id={`${k}-err`} aria-hidden="true">{errors[k]}</span> : null
  const inv = (k: keyof typeof form) => ({ name: k, 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': errors[k]?.trim() ? `${k}-err` : undefined })

  return <AuthShell heading={register ? <>Your first evidence report, <em>this week.</em></> : <>Welcome back. <em>Your jobs are where you left them.</em></>}>
      <form className="auth-card" onSubmit={submit} noValidate>
        <Link href="/" className="auth-brand mobile"><ColosseumLogo className="auth-logo" /><span>Colosseum</span></Link>
        <h1>{register ? 'Create your account' : 'Sign in'}</h1>
        <p className="auth-sub">{register ? 'Free to start. A sample job is ready inside so you can try everything.' : 'Use the email and password you signed up with.'}</p>
        {register && <>
          <label>Your name<input {...inv('name')} required autoComplete="name" value={form.name} onChange={set('name')} placeholder="Alex Morgan" />{err('name')}</label>
          <div className="auth-row">
            <label>Business name<input {...inv('organisation')} required autoComplete="organization" value={form.organisation} onChange={set('organisation')} placeholder="Southern Cross Restoration" />{err('organisation')}</label>
            <label className="auth-state">State<select value={form.state} onChange={set('state')}>{STATES.map(s => <option key={s}>{s}</option>)}</select></label>
          </div>
          <label><span>Your role <span className="auth-opt">optional</span></span><input autoComplete="organization-title" value={form.jobTitle} onChange={set('jobTitle')} placeholder="Senior restoration technician" /></label>
        </>}
        <label>Email<input {...inv('email')} required type="email" autoComplete="email" value={form.email} onChange={set('email')} placeholder="you@business.com.au" />{err('email')}</label>
        <label><span className="auth-label-row">Password{!register && <Link href="/forgot-password" className="auth-forgot">Forgot password?</Link>}</span>
          <span className="auth-pass"><input {...inv('password')} required type={show ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : undefined} value={form.password} onChange={set('password')} placeholder={register ? 'At least 8 characters' : ''} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>
          {err('password')}
        </label>
        <button className="auth-btn" disabled={busy}>{busy ? <><Loader2 size={16} className="spin" />{register ? 'Creating your workspace…' : 'Signing in…'}</> : <>{register ? 'Create account' : 'Sign in'}<ArrowRight size={16} /></>}</button>
        <p className="auth-switch">{register ? <>Already have an account? <Link href="/login">Sign in</Link></> : <>New to Colosseum? <Link href="/register">Create an account</Link></>}</p>
        <p className="auth-fine"><LockKeyhole size={13} />Passwords are hashed. Sessions use a secure, http-only cookie.</p>
        <Link href="/#tour" className="auth-demo">Just looking? Try the live demo without an account</Link>
      </form>
  </AuthShell>
}

// Shared two-column layout for sign in, sign up and password reset.
export function AuthShell({ heading, children }: { heading: React.ReactNode; children: React.ReactNode }) {
  return <main className="auth">
    <section className="auth-side" aria-hidden={false}>
      <Link href="/" className="auth-brand"><ColosseumLogo className="auth-logo" /><span>Colosseum</span></Link>
      <div className="auth-pitch">
        <h2>{heading}</h2>
        <ul>
          <li><Check size={16} />Every record for a job on one timeline</li>
          <li><Check size={16} />Findings tied to the records behind them</li>
          <li><Check size={16} />Free watermarked drafts, any time</li>
          <li><Check size={16} />Pricing is not yet open for purchase.</li>
        </ul>
      </div>
      <p className="auth-side-foot">Built for Australian restorers · mould and indoor-air jobs</p>
    </section>
    <section className="auth-main">
      <Link href="/" className="auth-back" aria-label="Back to the home page"><span className="auth-back-ic"><ArrowLeft size={16} /></span>Back to home</Link>
      {children}
    </section>
  </main>
}
