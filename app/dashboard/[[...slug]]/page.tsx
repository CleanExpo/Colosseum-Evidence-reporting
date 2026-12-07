'use client'

import { useEffect, useState } from 'react'
import ColosseumApp, { type AccountBootstrap } from '@/components/colosseum-app'
import { ColosseumLogo } from '@/components/brand'

export default function WorkspacePage() {
  const [data, setData] = useState<AccountBootstrap | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetch('/api/workspace', { cache: 'no-store' })
      .then(async res => {
        if (res.status === 401) { window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`; return }
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not load your workspace')
        setData(await res.json())
      })
      .catch(e => setError(e.message))
  }, [])
  if (data) return <ColosseumApp account={data} />
  return <div className="auth-loading">
    <ColosseumLogo className="auth-loading-logo" />
    {error ? <><p>{error}</p><button className="auth-btn" onClick={() => window.location.reload()}>Try again</button></> : <p>Loading your workspace…</p>}
  </div>
}
