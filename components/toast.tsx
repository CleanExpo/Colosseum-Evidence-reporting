'use client'

// App-wide toasts. Call toast.success('Saved') from anywhere in client code; <Toaster /> in the root layout shows them.
// toast.flash() keeps a toast in sessionStorage so it appears after a full page redirect (sign in, sign out).
import { useEffect, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react'

export type ToastTone = 'success' | 'error' | 'info' | 'warning' | 'loading'
export type ToastInput = { title: string; description?: string; tone?: ToastTone; duration?: number; id?: string }
type ToastItem = Required<Omit<ToastInput, 'description'>> & { description?: string; createdAt: number }

const FLASH_KEY = 'colosseum-flash'
const DEFAULT_MS: Record<ToastTone, number> = { success: 4000, info: 4500, warning: 6000, error: 7000, loading: 60_000 }

let items: ToastItem[] = []
const listeners = new Set<() => void>()
const emit = () => { items = [...items]; listeners.forEach(l => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

function show(input: ToastInput) {
  const tone = input.tone ?? 'info'
  const id = input.id ?? Math.random().toString(36).slice(2)
  const next: ToastItem = { id, tone, title: input.title, description: input.description, duration: input.duration ?? DEFAULT_MS[tone], createdAt: Date.now() }
  const at = items.findIndex(t => t.id === id)
  if (at >= 0) items[at] = next
  else items = [...items, next].slice(-4)
  emit()
  return id
}

export function dismiss(id?: string) {
  items = id ? items.filter(t => t.id !== id) : []
  emit()
}

type Opts = Omit<ToastInput, 'title' | 'tone'>
export const toast = Object.assign((title: string, opts: Opts & { tone?: ToastTone } = {}) => show({ title, ...opts }), {
  success: (title: string, opts: Opts = {}) => show({ title, ...opts, tone: 'success' }),
  error: (title: string, opts: Opts = {}) => show({ title, ...opts, tone: 'error' }),
  info: (title: string, opts: Opts = {}) => show({ title, ...opts, tone: 'info' }),
  warning: (title: string, opts: Opts = {}) => show({ title, ...opts, tone: 'warning' }),
  loading: (title: string, opts: Opts = {}) => show({ title, ...opts, tone: 'loading' }),
  dismiss,
  // Shown on the next page load in this tab.
  flash: (input: ToastInput) => { try { sessionStorage.setItem(FLASH_KEY, JSON.stringify(input)) } catch { /* private mode */ } },
})

const ICONS = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle, loading: Loader2 }

function ToastCard({ item }: { item: ToastItem }) {
  const [leaving, setLeaving] = useState(false)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const left = item.duration - (Date.now() - item.createdAt)
    const t = window.setTimeout(() => setLeaving(true), Math.max(0, left))
    return () => window.clearTimeout(t)
  }, [item, paused])
  useEffect(() => {
    if (!leaving) return
    const t = window.setTimeout(() => dismiss(item.id), 180)
    return () => window.clearTimeout(t)
  }, [leaving, item.id])
  const Icon = ICONS[item.tone]
  return <div className={`tst tst-${item.tone} ${leaving ? 'tst-out' : ''}`} role={item.tone === 'error' ? 'alert' : 'status'}
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
    <span className="tst-icon"><Icon size={17} className={item.tone === 'loading' ? 'spin' : undefined} /></span>
    <div className="tst-body"><strong>{item.title}</strong>{item.description && <p>{item.description}</p>}</div>
    {item.tone !== 'loading' && <button className="tst-close" aria-label="Dismiss" onClick={() => setLeaving(true)}><X size={14} /></button>}
    {item.tone !== 'loading' && <span className="tst-bar" style={{ animationDuration: `${item.duration}ms`, animationPlayState: paused ? 'paused' : 'running' }} />}
  </div>
}

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => items, () => items)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(FLASH_KEY)
      if (!raw) return
      sessionStorage.removeItem(FLASH_KEY)
      show(JSON.parse(raw))
    } catch { /* ignore */ }
  }, [])
  return <div className="tst-region" aria-live="polite" aria-relevant="additions">
    {list.map(t => <ToastCard key={t.id + t.createdAt} item={t} />)}
  </div>
}
