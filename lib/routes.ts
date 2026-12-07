// Dashboard URLs. Each workspace page has its own address so links, refresh and the back button all work.
export const DASHBOARD = '/dashboard'

const TOP: Record<string, string> = {
  Overview: '',
  Jobs: '/jobs',
  Reports: '/reports',
  'Billing & usage': '/billing',
  Settings: '/settings',
}
const JOB: Record<string, string> = {
  'Evidence library': 'evidence',
  Timeline: 'timeline',
  'Findings & analysis': 'findings',
  'Report builder': 'report',
}

export function pathFor(view: string, jobRef?: string) {
  if (view in TOP) return DASHBOARD + TOP[view]
  if (view in JOB && jobRef) return `${DASHBOARD}/jobs/${encodeURIComponent(jobRef)}/${JOB[view]}`
  return DASHBOARD
}

// Turns a pathname back into a view (and the job it's about). Unknown paths fall back to the overview.
export function viewFor(pathname: string): { view: string; jobRef?: string; known: boolean } {
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean)
  if (parts[0] !== 'dashboard') return { view: 'Overview', known: false }
  const [, section, ref, tab] = parts
  if (!section) return { view: 'Overview', known: true }
  const top = Object.entries(TOP).find(([, p]) => p === `/${section}`)
  if (top && !ref) return { view: top[0], known: true }
  if (section === 'jobs' && ref) {
    const jobRef = decodeURIComponent(ref)
    const job = Object.entries(JOB).find(([, p]) => p === (tab ?? 'evidence'))
    if (job && parts.length <= 4) return { view: job[0], jobRef, known: true }
  }
  return { view: 'Overview', known: false }
}

// Only same-site dashboard paths are allowed as a post-login destination.
export function safeNext(next: string | null | undefined) {
  if (!next || !next.startsWith(DASHBOARD) || next.startsWith('//') || /[\\\r\n]/.test(next)) return DASHBOARD
  return next
}
