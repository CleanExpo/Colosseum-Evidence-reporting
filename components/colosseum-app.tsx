'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Activity, AlertCircle, ArrowDownUp, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, Check, CheckCircle2,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardCheck, Clock3, CloudUpload, CreditCard, FileCheck,
  FileImage, FileText, Filter, FolderClosed, FolderOpen, HelpCircle, Home, Keyboard, Layers3, ListFilter, LockKeyhole,
  Eye, Loader2, Menu, PenLine, Plus, RotateCcw, Search, Settings2, ShieldCheck, Sparkles, Trash2, Upload, UserRound, X,
} from 'lucide-react'
import { toast } from '@/components/toast'
import { AccountSecurity } from '@/components/account-security'
import { pathFor, viewFor } from '@/lib/routes'
import { findingId, idNumber, nextJobId } from '@/lib/ids'
import { renumberTakenWithMap, type Held } from '@/lib/renumber'
import { serialFlusher, addRenames, resolveId, originOf, emptyRenames, confirmedRef, splitUploads, uploadOutcome, nextRecordIds, dropUploadsFor, type Confirmed, type Renames } from '@/lib/save-guard'
import MarketingSite from '@/components/marketing-site'
import { GettingStarted, OnboardingFlow, type ChecklistItem } from '@/components/onboarding'
import { ColosseumLogo } from '@/components/brand'
import { SamplingChart } from '@/components/sampling-chart'
import { ReportDocument } from '@/components/report-document'
import { templateDraft, toDraftRequest, type ReportDraft } from '@/lib/report-draft'
import { GST_NOTE, NEUTRAL_REPORT_LINE, NOT_YET_OPEN, PRICE_LINE, PRICING_STATUS } from '@/lib/copy'
import {
  FINDING_STATUSES, formatMoney, initialFindings, initialJobs, initialRecords, recordTime,
  samplingPhases, samplingSeries, todayStamp,
  type Finding, type Job, type LedgerEntry, type Profile, type RecordItem, type ReportExport,
} from '@/lib/demo-data'

// ---------- persistence ----------
const STORE_KEY = 'colosseum-demo-v2'
type Store = { jobs: Job[]; records: RecordItem[]; findings: Finding[]; credits: number; ledger: LedgerEntry[]; exports: ReportExport[]; addons: string[]; profile: Profile; selectedJobId: string; reviewed: Record<string, string[]>; requested: string[]; onboarded: boolean; checklistHidden: boolean; workTypes: string[]; progress: string[] }
const seed = (): Store => ({ jobs: initialJobs, records: initialRecords, findings: initialFindings, credits: 0, ledger: [], exports: [], addons: [], profile: { organization: 'Southern Cross Restoration', name: 'Alex Morgan', role: 'Senior restoration technician', state: 'QLD' }, selectedJobId: initialJobs[0].id, reviewed: {}, requested: [], onboarded: false, checklistHidden: false, workTypes: ['Water damage', 'Mould remediation'], progress: [] })

function useStore() {
  const [store, setStore] = useState<Store>(seed)
  const loaded = useRef(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORE_KEY)
      if (raw) setStore({ ...seed(), ...JSON.parse(raw) })
    } catch { /* ignore broken storage */ }
    loaded.current = true
    setReady(true)
  }, [])
  useEffect(() => {
    if (!loaded.current) return
    // File previews are object URLs that only live for this tab, so they are never saved.
    const saveable = { ...store, records: store.records.map(({ fileUrl, ...rest }) => rest) }
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(saveable)) } catch { /* storage full or blocked */ }
  }, [store])
  const update = useCallback((patch: Partial<Store> | ((s: Store) => Partial<Store>)) => setStore(s => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) })), [])
  const reset = useCallback(() => { window.localStorage.removeItem(STORE_KEY); setStore(seed()) }, [])
  return { store, update, reset, ready }
}

// ---------- account mode: server-backed store ----------
export type AccountBootstrap = { user: { id: string; email: string; name: string }; store: Store }
type SaveState = 'saved' | 'saving' | 'error'
const contentOf = (s: Store) => ({
  // Every record is saved, a record still waiting for its file included (its local file link is never sent). The save
  // creates the row; the upload may only fill a row this tab created (UNI-3904).
  jobs: s.jobs, records: s.records.map(({ fileUrl, ...r }) => r), findings: s.findings,
  settings: { selectedJobId: s.selectedJobId, reviewed: s.reviewed, requested: s.requested, onboarded: s.onboarded, checklistHidden: s.checklistHidden, workTypes: s.workTypes, progress: s.progress, state: s.profile.state },
  profile: s.profile,
})
type Content = ReturnType<typeof contentOf>
function diffSet<T extends { id: string }>(prev: T[], next: T[]) {
  const before = new Map(prev.map(i => [i.id, JSON.stringify(i)]))
  const ids = new Set(next.map(i => i.id))
  return { upsert: next.filter(i => before.get(i.id) !== JSON.stringify(i)), remove: prev.filter(i => !ids.has(i.id)).map(i => i.id) }
}
// Jobs, records and findings: new items go in `create`, which the server never lets overwrite a saved row (UNI-3904).
function ownedSet<T extends { id: string }>(prev: T[], next: T[]) {
  const { upsert, remove } = diffSet(prev, next)
  const had = new Set(prev.map(i => i.id))
  return { create: upsert.filter(i => !had.has(i.id)), update: upsert.filter(i => had.has(i.id)), remove }
}
async function api<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: init?.body instanceof FormData ? init?.headers : { 'Content-Type': 'application/json', ...init?.headers } })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) { window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`; throw new Error('Please sign in') }
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Request failed'), { status: res.status, code: data.code, data })
  return data as T
}
function useAccountStore(initial: Store) {
  // The store and its renumbering record change together, in one update, so an open edit window can always find
  // where its item went (UNI-3904).
  const [state, setState] = useState<{ store: Store; renames: Renames }>(() => ({ store: initial, renames: emptyRenames() }))
  const { store, renames } = state
  const [saveState, setSaveState] = useState<SaveState>('saved')
  // Jobs and records a save from this tab has stored. Only these numbers may be named by upload, export or AI draft (UNI-3904).
  const [confirmed, setConfirmed] = useState<Confirmed>(() => ({ jobs: new Set(initial.jobs.map(j => j.id)), records: new Set(initial.records.map(r => r.id)), keys: new Map() }))
  const synced = useRef<Content>(contentOf(initial))
  // The highest record number this tab has used, deleted records included. New and renumbered records go above it.
  const recordHigh = useRef<number>(Math.max(0, ...initial.records.map(r => idNumber(r.id))))
  const latest = useRef<Store>(initial)
  const timer = useRef<number | undefined>(undefined)
  // One save at a time, always from the latest state (UNI-3904).
  const flush = useMemo(() => serialFlusher(async () => {
    const now = contentOf(latest.current); const prev = synced.current
    const jobs = ownedSet(prev.jobs, now.jobs), records = ownedSet(prev.records, now.records), findings = ownedSet(prev.findings, now.findings)
    const settingsChanged = JSON.stringify(prev.settings) !== JSON.stringify(now.settings)
    const profileChanged = JSON.stringify(prev.profile) !== JSON.stringify(now.profile)
    const any = jobs.create.length + jobs.update.length + jobs.remove.length + records.create.length + records.update.length + records.remove.length + findings.create.length + findings.update.length + findings.remove.length
    if (!any && !settingsChanged && !profileChanged) return
    setSaveState('saving')
    try {
      if (profileChanged) await api('/api/account', { method: 'PATCH', body: JSON.stringify(now.profile) })
      let keys: { [ref: string]: string } = {}
      if (any || settingsChanged) keys = (await api<{ uploadKeys?: { [ref: string]: string } }>('/api/workspace/sync', { method: 'PUT', body: JSON.stringify({ jobs, records, findings, settings: settingsChanged ? now.settings : undefined }) })).uploadKeys ?? {}
      synced.current = now
      setConfirmed(c => ({ jobs: new Set(now.jobs.map(j => j.id)), records: new Set(now.records.map(r => r.id)), keys: new Map([...c.keys, ...Object.entries(keys)]) }))
      setSaveState('saved')
    } catch (error) {
      // Another tab saved a job, record or finding under the same new number. Nothing was written: give this tab's unsaved new
      // items free numbers and the store change saves them again (UNI-3904).
      const held = (error as { code?: string; data?: { held?: Held } }).code === 'id_taken' ? (error as { data?: { held?: Held } }).data?.held : undefined
      if (held) {
        // Saves never overlap, so synced.current lists exactly what this tab has saved.
        const saved = { jobs: new Set(synced.current.jobs.map(j => j.id)), findings: new Set(synced.current.findings.map(f => f.id)), records: new Set(synced.current.records.map(r => r.id)) }
        setState(st => {
          const out = renumberTakenWithMap(st.store, saved, held, { records: recordHigh.current })
          recordHigh.current = Math.max(recordHigh.current, ...out.store.records.map(r => idNumber(r.id)))
          return out.store === st.store ? st : { store: out.store, renames: addRenames(st.renames, out.jobs, out.findings, out.records) }
        })
        setSaveState('saving')
        return
      }
      setSaveState('error')
    }
  }), [])
  useEffect(() => {
    latest.current = store
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { void flush() }, 700)
    return () => window.clearTimeout(timer.current)
  }, [store, flush])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (JSON.stringify(contentOf(store)) !== JSON.stringify(synced.current)) { void flush(); e.preventDefault() } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [store, flush])
  const update = useCallback((patch: Partial<Store> | ((s: Store) => Partial<Store>)) => setState(st => ({ ...st, store: { ...st.store, ...(typeof patch === 'function' ? patch(st.store) : patch) } })), [])
  return { store, update, reset: () => undefined, ready: true, saveState, renames, confirmed, recordHigh }
}

// ---------- helpers ----------
const navGroups = [
  { title: 'WORKSPACE', items: [{ label: 'Overview', icon: Home }, { label: 'Jobs', icon: FolderClosed }, { label: 'Reports', icon: FileCheck }, { label: 'Billing & usage', icon: CreditCard }] },
  { title: 'CURRENT JOB', items: [{ label: 'Evidence library', icon: Layers3 }, { label: 'Timeline', icon: Activity }, { label: 'Findings & analysis', icon: ShieldCheck }, { label: 'Report builder', icon: FileText }] },
]
const statusClass = (status: string) => status === 'Verified against source' || status === 'Reviewed' ? 'status-green' : status === 'Conflicting evidence' ? 'status-red' : status === 'Needs clarification' || status === 'Needs review' ? 'status-amber' : 'status-blue'
const jobTone = (status: string) => status === 'Report draft' ? 'status-violet' : status === 'Evidence gathering' ? 'status-amber' : 'status-blue'
const tagTone: Record<string, string> = { 'Recorded measurement': 'blue', 'Record received': 'violet', 'Site observation': 'green', 'Reported event': 'amber', 'Work record': 'gray', 'Date incomplete': 'gray' }
const refId = (ref: string) => ref.match(/DOC-\d+/)?.[0]
const REPORT_SECTIONS = ['Job information', 'Executive summary', 'Scope & purpose', 'Records reviewed', 'Event timeline', 'Sampling before, during & after', 'Findings', 'Evidence & inconsistencies', 'Missing information', 'Limitations', 'Reviewer notes', 'Source register']

function Badge({ children, tone = '' }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>
}
function IconButton({ label, children, onClick }: { label: string; children: React.ReactNode; onClick?: () => void }) {
  return <button className="icon-button" aria-label={label} onClick={onClick}>{children}</button>
}
function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: React.ReactNode; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-actions">{action}</div>}</div>
}
function JobEyebrow({ job, onSwitch }: { job: Job; onSwitch: () => void }) {
  return <span className="job-eyebrow">{job.name} · {job.id}<button onClick={onSwitch}>Switch job</button></span>
}

const JOB_VIEWS = ['Evidence library', 'Timeline', 'Findings & analysis', 'Report builder']
function crumbs(active: string, jobName: string): { label: string; to: string }[] {
  const root = { label: 'Workspace', to: 'Overview' }
  if (active === 'Overview') return [root, { label: 'Overview', to: 'Overview' }]
  if (JOB_VIEWS.includes(active)) return [root, { label: 'Jobs', to: 'Jobs' }, { label: jobName, to: 'Evidence library' }, { label: active, to: active }]
  return [root, { label: active, to: active }]
}
// ---------- shell ----------
function Topbar({ search, setSearch, onMenu, active, onHelp, onAccount, searchRef, profile, jobName, onNavigate }: { jobName: string; onNavigate: (view: string) => void; profile: Profile; search: string; setSearch: (v: string) => void; onMenu: () => void; active: string; onHelp: () => void; onAccount: () => void; searchRef: React.RefObject<HTMLInputElement | null> }) {
  return <header className="topbar"><button className="mobile-menu" aria-label="Open menu" onClick={onMenu}><Menu size={19} /></button><nav className="crumb" aria-label="Breadcrumb"><ol>{crumbs(active, jobName).map((c, k, all) => <li key={c.label + k}>{k > 0 && <ChevronRight size={14} className="crumb-sep" aria-hidden />}{k === all.length - 1 ? <strong aria-current="page">{c.label}</strong> : <button type="button" onClick={() => onNavigate(c.to)} title={`Go to ${c.label}`}>{c.label}</button>}</li>)}</ol></nav><div className="top-actions"><label className="search-box"><Search size={16} /><input ref={searchRef} aria-label="Search records" placeholder="Search jobs, records, findings…" value={search} onChange={e => setSearch(e.target.value)} />{search ? <button className="search-clear" aria-label="Clear search" onClick={() => setSearch('')}><X size={13} /></button> : <kbd>⌘ K</kbd>}</label><span className="top-divider" /><button className="help-button" onClick={onHelp}><CircleHelp size={17} /><span>Help</span></button><WorkspaceSwitch profile={profile} onAccount={onAccount} /></div></header>
}
function WorkspaceSwitch({ profile, onAccount }: { profile: Profile; onAccount: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  return <div className="tb-org-wrap" ref={ref}>
    <button className="tb-org" aria-haspopup="menu" aria-expanded={open} title={profile.organization} onClick={() => setOpen(!open)}>
      <span className="tb-org-av">{profile.organization[0] ?? 'W'}</span>
      <span className="tb-org-name">{profile.organization}<small>{profile.state ?? 'Australia'} · Workspace</small></span>
      <ChevronDown size={15} className="tb-org-chev" />
    </button>
    {open && <div className="tb-menu" role="menu">
      <div className="tb-menu-item current"><Check size={14} /><span>{profile.organization}<small>Current workspace</small></span></div>
      <div className="tb-menu-item muted">More workspaces arrive with team accounts</div>
      <button type="button" role="menuitem" className="tb-menu-item action" onClick={() => { setOpen(false); onAccount() }}><Settings2 size={14} /><span>Account settings</span></button>
    </div>}
  </div>
}

function Sidebar({ active, setActive, collapsed, setCollapsed, jobCount, credits, profile, job }: { active: string; setActive: (v: string) => void; collapsed: boolean; setCollapsed: (v: boolean) => void; jobCount: number; credits: number; profile: Profile; job: Job }) {
  const initials = profile.name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
  const item = (label: string, Icon: typeof Home, extra?: React.ReactNode) => <button key={label} title={label} className={`sb-item${active === label ? ' on' : ''}`} aria-current={active === label ? 'page' : undefined} onClick={() => setActive(label)}>
    <span className="sb-ic"><Icon size={17} strokeWidth={1.9} /></span><span className="sb-txt sb-label">{label}</span>{extra}
  </button>
  const [workspace, current] = navGroups
  return <aside className={`sidebar sb${collapsed ? ' collapsed' : ''}`}>
    <div className="sb-brand">
      <span className="sb-logo"><ColosseumLogo /></span>
      <span className="sb-txt sb-name">Colosseum<small>Evidence workspace</small></span>
      <button className="sb-collapse" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}><ChevronLeft size={15} /></button>
    </div>
    <nav className="sb-nav" aria-label="Main navigation">
      <div className="sb-cap sb-txt">Workspace</div>
      {workspace.items.map(({ label, icon }) => item(label, icon, label === 'Jobs' ? <span className="sb-txt sb-count">{jobCount}</span> : undefined))}
      <div className="sb-job">
        <div className="sb-cap sb-txt">Current job</div>
        <div className="sb-job-card sb-txt" title={job.name}><span className="sb-job-dot" /><span><strong>{job.name}</strong><small>{job.id} · {job.status}</small></span></div>
        <div className="sb-job-items">{current.items.map(({ label, icon }) => item(label, icon))}</div>
      </div>
    </nav>
    <div className="sb-bottom">
      <button className="sb-credits" title={PRICING_STATUS} onClick={() => setActive('Billing & usage')}>
        <span className="sb-credits-ic"><CreditCard size={16} /></span>
        <span className="sb-txt sb-credits-body"><span className="sb-credits-top"><b>Pricing</b> not yet open</span><small>{credits ? 'Clean exports ready' : 'Drafts are watermarked'}</small></span>
        <ChevronRight size={16} className="sb-txt sb-credits-go" />
      </button>
      {item('Settings', Settings2)}
      <button className="sb-item" title="Back to site" onClick={() => setActive('Marketing site')}><span className="sb-ic"><ArrowLeft size={17} strokeWidth={1.9} /></span><span className="sb-txt sb-label">Back to site</span></button>
      <button className="sb-user" title={profile.name} onClick={() => setActive('Settings')}>
        <span className="sb-user-av">{initials}<i /></span>
        <span className="sb-txt sb-user-txt"><strong>{profile.name}</strong><small>{profile.role}</small></span>
        <UserRound size={15} className="sb-txt" />
      </button>
    </div>
  </aside>
}

// ---------- overview ----------
function Dashboard({ jobs, records, findings, exports, setActive, onCreate, onOpenJob, search, profile, credits, selectedJob, reviewedCount, gettingStarted }: { gettingStarted: React.ReactNode; jobs: Job[]; records: RecordItem[]; findings: Finding[]; exports: ReportExport[]; setActive: (v: string) => void; onCreate: () => void; onOpenJob: (job: Job, view?: string) => void; search: string; profile: Profile; credits: number; selectedJob: Job; reviewedCount: number }) {
  const visible = jobs.filter(j => `${j.name} ${j.address} ${j.id}`.toLowerCase().includes(search.toLowerCase()))
  const awaiting = findings.filter(f => f.status !== 'Verified against source')
  const gaps = findings.filter(f => f.gap.trim())
  const gapJobs = new Set(gaps.map(g => g.jobId)).size
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const pct = Math.round(reviewedCount / REPORT_SECTIONS.length * 100)
  const recent = [...records].sort((a, b) => recordTime(b.date) - recordTime(a.date)).slice(0, 3)
  return <><SectionHeading eyebrow="WORKSPACE OVERVIEW" title={`${greeting}, ${profile.name.split(' ')[0]}`} description="Your active jobs and the evidence work that needs your attention." action={<button className="button-primary" onClick={onCreate}><Plus size={16} />New job</button>} />
    {gettingStarted}
    <div className="dashboard-grid"><div className="main-column">
      <div className="metric-strip">
        <div className="metric"><div className="metric-label">Active jobs <FolderOpen size={15} /></div><strong>{String(jobs.length).padStart(2, '0')}</strong><span>{records.length} source records in total</span></div>
        <div className="metric"><div className="metric-label">Awaiting your review <ClipboardCheck size={15} /></div><strong>{String(awaiting.length).padStart(2, '0')}</strong><span>Findings not yet verified</span></div>
        <div className="metric"><div className="metric-label">Open evidence gaps <AlertCircle size={15} /></div><strong>{String(gaps.length).padStart(2, '0')}</strong><span>Across {gapJobs} job{gapJobs === 1 ? '' : 's'}</span></div>
      </div>
      <div className="panel jobs-panel"><div className="panel-heading"><div><h2>Recent jobs</h2><p>Open a job to work on its evidence</p></div><button className="text-link" onClick={() => setActive('Jobs')}>View all jobs <ArrowRight size={14} /></button></div>
        <div className="job-list">{visible.map(job => { const jr = records.filter(r => r.jobId === job.id).length; const jf = findings.filter(f => f.jobId === job.id); const open = jf.filter(f => f.status !== 'Verified against source').length; return <button className="job-row" key={job.id} onClick={() => onOpenJob(job)}><div className="job-icon"><FileText size={18} /></div><div className="job-main"><div className="job-title-line"><strong>{job.name}</strong><Badge tone={jobTone(job.status)}>{job.status}</Badge></div><span>{job.id} <i>·</i> {job.address}</span></div><div className="job-meta"><strong>{jr} records</strong><span>{jf.length} findings</span></div><div className="job-review"><small>{open ? `${open} awaiting review` : jf.length ? 'All findings verified' : 'No findings yet'}</small><span>Updated {job.updated}</span></div><ChevronRight size={16} className="row-chevron" /></button> })}{visible.length === 0 && <div className="evidence-empty"><Search size={16} /><strong>No jobs match “{search}”</strong></div>}</div></div>
      <div className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Latest records and exports</p></div></div><div className="activity-list">
        {exports.slice(0, 2).map(ex => <div className="activity-item" key={ex.id}><span className="activity-icon review-icon"><FileCheck size={14} /></span><div><p>{ex.mode === 'professional' ? 'Clean draft' : 'Watermarked draft'} exported for <b>{ex.jobName}</b></p><span>{ex.date} <i>·</i> {profile.name}</span></div></div>)}
        {recent.map(r => <div className="activity-item" key={r.id}><span className="activity-icon upload-icon"><Upload size={14} /></span><div><p><strong>{r.name}</strong> in <b>{jobs.find(j => j.id === r.jobId)?.name ?? 'a job'}</b></p><span>{r.date} <i>·</i> {r.status}</span></div></div>)}
      </div></div>
    </div>
      <aside className="right-column">
        <div className="review-card"><div className="review-card-top"><div className="review-symbol"><ClipboardCheck size={18} /></div><span className="review-dot" /></div><div className="eyebrow">READY FOR YOUR ATTENTION</div><h3>{selectedJob.name}</h3><p>Report sections you have reviewed for this job. A clean export needs every section reviewed.</p><div className="review-progress"><span>Review progress</span><strong>{reviewedCount} of {REPORT_SECTIONS.length}</strong></div><div className="progress-track"><span style={{ width: `${pct}%` }} /></div><button className="button-dark" onClick={() => setActive('Report builder')}>Continue review <ArrowRight size={15} /></button><small className="review-credit-note">{NEUTRAL_REPORT_LINE}</small></div>
        <div className="panel gaps-panel"><div className="panel-heading"><div><h2>Open questions</h2><p>Each gap names who holds the answer</p></div><span className="small-count">{gaps.length}</span></div><div className="gap-list">{gaps.slice(0, 4).map((g, i) => { const job = jobs.find(j => j.id === g.jobId); return <button key={g.id} onClick={() => job && onOpenJob(job, 'Findings & analysis')}><span className={`gap-marker ${['amber-marker', 'blue-marker', 'gray-marker'][i % 3]}`} /><span><strong>{g.question}</strong><small>{job?.name} <i>·</i> {g.holder}</small></span><ChevronRight size={14} /></button> })}</div><button className="text-link gap-link" onClick={() => setActive('Findings & analysis')}>Review all gaps <ArrowRight size={14} /></button></div>
        <div className="principle-note"><span className="principle-mark">“</span><p>Colosseum organises the evidence.<br /><strong>The judgement stays with you.</strong></p></div>
      </aside></div></>
}

// ---------- jobs ----------
function JobsView({ jobs, records, findings, onCreate, onOpenJob, search, setSearch }: { jobs: Job[]; records: RecordItem[]; findings: Finding[]; onCreate: () => void; onOpenJob: (job: Job) => void; search: string; setSearch: (v: string) => void }) {
  const [status, setStatus] = useState('All statuses')
  const [sort, setSort] = useState('Recently updated')
  const statuses = Array.from(new Set(jobs.map(j => j.status)))
  const count = (job: Job) => records.filter(r => r.jobId === job.id).length
  const filtered = jobs.filter(j => `${j.name} ${j.id} ${j.address} ${j.client}`.toLowerCase().includes(search.toLowerCase()) && (status === 'All statuses' || j.status === status))
  const sorted = sort === 'Name' ? [...filtered].sort((a, b) => a.name.localeCompare(b.name)) : sort === 'Most records' ? [...filtered].sort((a, b) => count(b) - count(a)) : filtered
  return <><SectionHeading eyebrow="WORKSPACE" title="Jobs" description="Every mould and indoor-air job, with its records in one place." action={<button className="button-primary" onClick={onCreate}><Plus size={16} />Create job</button>} />
    <div className="toolbar"><label className="inline-search"><Search size={15} /><input placeholder="Filter jobs…" value={search} onChange={e => setSearch(e.target.value)} /></label><label className="filter-select-wrap"><ListFilter size={14} /><select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}><option>All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label><label className="filter-select-wrap"><ArrowDownUp size={14} /><select aria-label="Sort jobs" value={sort} onChange={e => setSort(e.target.value)}><option>Recently updated</option><option>Name</option><option>Most records</option></select></label><span className="toolbar-count">{sorted.length} jobs</span></div>
    <div className="panel table-panel"><div className="table-head jobs-table"><span>JOB</span><span>CLIENT</span><span>STATUS</span><span>RECORDS</span><span>LAST UPDATED</span><span /></div>{sorted.map(job => <button key={job.id} className="table-row jobs-table" onClick={() => onOpenJob(job)}><span><strong>{job.name}</strong><small>{job.id} · {job.address}</small></span><span>{job.client}</span><span><Badge tone={jobTone(job.status)}>{job.status}</Badge></span><span>{count(job)} records · {findings.filter(f => f.jobId === job.id).length} findings</span><span>{job.updated}</span><ChevronRight size={15} /></button>)}{sorted.length === 0 && <div className="evidence-empty"><Search size={16} /><strong>No jobs match these filters</strong><span>Clear the search or pick another status.</span></div>}</div></>
}

// ---------- evidence ----------
function EvidenceView({ job, records, onUpload, search, onOpen, onSwitchJob, live = false, unconfirmed = 0, onRetry }: { live?: boolean; unconfirmed?: number; onRetry?: () => void; job: Job; records: RecordItem[]; onUpload: (files: FileList | null) => void; search: string; onOpen: (v: RecordItem) => void; onSwitchJob: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [category, setCategory] = useState('All records')
  const [reviewFilter, setReviewFilter] = useState('All review states')
  const [dragging, setDragging] = useState(false)
  const shown = records.filter(record => (`${record.name} ${record.id} ${record.type}`).toLowerCase().includes(search.toLowerCase()) && (category === 'All records' || record.type === category) && (reviewFilter === 'All review states' || record.status === reviewFilter))
  return <><SectionHeading eyebrow={<JobEyebrow job={job} onSwitch={onSwitchJob} />} title="Evidence library" description="Every record for this job, each one traceable back to the original." action={<><input ref={fileInput} className="sr-only" type="file" multiple accept=".pdf,.doc,.docx,.csv,.xlsx,image/jpeg,image/png" onChange={e => { onUpload(e.target.files); e.currentTarget.value = '' }} /><button className="button-primary" onClick={() => fileInput.current?.click()}><Upload size={15} />Upload records</button></>} />
    <div className={`dropzone ${dragging ? 'is-dragging' : ''}`} onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); onUpload(e.dataTransfer.files) }}><div className="upload-symbol"><CloudUpload size={20} /></div><div><strong>Drop leak reports, readings, lab results or photos here, or <button onClick={() => fileInput.current?.click()}>browse files</button></strong><span>PDF, DOCX, CSV, XLSX, JPG, PNG · Images and PDFs can be previewed</span></div><span className="dropzone-right"><LockKeyhole size={12} /> {live ? 'Saved to your workspace · up to 10 MB each' : 'Files stay in this browser'}</span></div>
    {unconfirmed > 0 && <div className="analysis-banner" role="status"><CloudUpload size={15} /><span><strong>{unconfirmed} upload{unconfirmed === 1 ? '' : 's'} not confirmed.</strong> The record is kept and its file is held in this tab until the upload is confirmed. Keep this tab open.</span>{onRetry && <button className="button-primary" onClick={onRetry}>Retry upload{unconfirmed === 1 ? '' : 's'}</button>}</div>}
    <div className="toolbar"><div className="filter-tabs" aria-label="Filter records by category">{['All records', ...Array.from(new Set(records.map(record => record.type)))].map(c => <button key={c} className={category === c ? 'selected' : ''} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</div><label className="filter-select-wrap"><Filter size={14} /><select aria-label="Filter records by review status" value={reviewFilter} onChange={event => setReviewFilter(event.target.value)}><option>All review states</option><option>Reviewed</option><option>Needs review</option></select></label><span className="toolbar-count" aria-live="polite">{shown.length} of {records.length} records</span></div>
    <div className="panel table-panel"><div className="table-head records-table"><span>RECORD</span><span>CATEGORY</span><span>RECORD DATE</span><span>FILE SIZE</span><span>REVIEW</span><span /></div>{shown.map(record => <button key={record.id} className="table-row records-table" onClick={() => onOpen(record)}><span className="record-name"><span className={`file-icon ${record.type === 'Photographs' ? 'image-file' : ''}`}>{record.type === 'Photographs' ? <FileImage size={16} /> : <FileText size={16} />}</span><span><strong>{record.name}</strong><small>{record.id}{record.fileUrl ? ' · preview available' : ''}</small></span></span><span>{record.type}</span><span>{record.date}</span><span>{record.size}</span><span><Badge tone={statusClass(record.status)}>{record.status}</Badge></span><ChevronRight size={15} /></button>)}{shown.length === 0 && <div className="evidence-empty"><Search size={16} /><strong>{records.length ? 'No records match these filters' : 'No records yet'}</strong><span>{records.length ? 'Try another category or review state.' : 'Upload the job’s leak report, readings, lab results and work diaries to start.'}</span></div>}</div></>
}

// ---------- timeline ----------
type TimelineEvent = { record: RecordItem; date: string; time: string; title: string; text: string; tag: string; tone: string; undated: boolean }
function buildEvents(records: RecordItem[]): TimelineEvent[] {
  return [...records].sort((a, b) => recordTime(b.date) - recordTime(a.date)).map(record => {
    const t = recordTime(record.date)
    const undated = t === -Infinity
    const [d, time] = record.date.split(' · ')
    const ev = record.event ?? { title: `${record.name} added`, text: 'Uploaded to the evidence library. Its own date has not been entered yet, so the upload date is shown.', tag: 'Record received' }
    const tag = undated ? 'Date incomplete' : ev.tag
    return { record, date: undated ? 'DATE NOT RECORDED' : d.toUpperCase(), time: undated ? '—' : time ?? '—', title: ev.title, text: ev.text, tag, tone: tagTone[tag] ?? 'gray', undated }
  })
}
function TimelineView({ job, records, onOpen, onSwitchJob }: { job: Job; records: RecordItem[]; onOpen: (v: RecordItem) => void; onSwitchJob: () => void }) {
  const [filter, setFilter] = useState('All events')
  const [showChart, setShowChart] = useState(true)
  const events = buildEvents(records)
  const hasSampling = samplingPhases.every(p => records.some(r => r.id === p.record))
  const tags = ['All events', ...Array.from(new Set(events.map(e => e.tag)))]
  const visible = filter === 'All events' ? events : events.filter(e => e.tag === filter)
  return <><SectionHeading eyebrow={<JobEyebrow job={job} onSwitch={onSwitchJob} />} title="Before, during and after" description="Every record on one timeline. Dates come from the records themselves. Nothing is guessed." action={hasSampling ? <button className="button-secondary" aria-pressed={showChart} onClick={() => setShowChart(!showChart)}><Activity size={15} />{showChart ? 'Hide sampling chart' : 'Show sampling chart'}</button> : undefined} />
    {hasSampling && showChart && <SamplingChart records={records} onOpenRecord={onOpen} />}
    <div className="timeline-controls"><div className="filter-tabs">{tags.map(t => <button key={t} className={filter === t ? 'selected' : ''} onClick={() => setFilter(t)}>{t}</button>)}</div><span className="timeline-legend"><span className="legend-dot" /> Source record <span className="legend-hatch" /> Date incomplete</span></div>
    <div className="timeline-wrap"><div className="timeline-list">{visible.map(event => <div className={`timeline-entry ${event.undated ? 'undated' : ''}`} key={event.record.id}><div className="timeline-date">{event.date}</div><div className={`timeline-node node-${event.tone}`}>{event.undated && <HelpCircle size={12} />}</div><button className="timeline-event" onClick={() => onOpen(event.record)}><div className="event-top"><span className="event-time"><Clock3 size={13} />{event.time}</span><Badge tone={`type-${event.tone}`}>{event.tag}</Badge><span className="event-ref">{event.record.id}</span></div><h3>{event.title}</h3><p>{event.text}</p><span className="event-source"><FileText size={13} />{event.record.type}<ArrowUpRight size={13} /></span></button></div>)}{visible.length === 0 && <div className="evidence-empty"><CalendarDays size={16} /><strong>No events yet</strong><span>Upload records in the evidence library and they appear here by date.</span></div>}</div><div className="timeline-footnote"><HelpCircle size={14} /><span>Records without a documented date stay undated. Colosseum does not infer or assign dates.</span></div></div></>
}

// ---------- findings ----------
function EvidencePanel({ title, kind, refs, records, onOpen }: { title: string; kind: 'support' | 'conflict'; refs: string[]; records: RecordItem[]; onOpen: (r: RecordItem) => void }) {
  return <div className={`evidence-panel ${kind}`}><div className="evidence-panel-title"><span className="evidence-indicator">{kind === 'support' ? <Check size={12} /> : <ArrowDownUp size={12} />}</span><strong>{title}</strong><span className="evidence-count">{refs.length}</span></div>{refs.length ? refs.map(ref => { const record = records.find(r => r.id === refId(ref)); return <button className="evidence-ref" key={ref} disabled={!record} onClick={() => record && onOpen(record)}><FileText size={14} /><span>{ref}</span><ArrowUpRight size={13} /></button> }) : <p className="empty-evidence">{kind === 'support' ? 'No supporting record linked yet.' : 'No conflicting records identified in the records reviewed.'}</p>}</div>
}
function NewFinding({ onSave, onCancel, records, initial, jobId, nextId }: { onSave: (f: Finding) => void; onCancel: () => void; records: RecordItem[]; initial?: Finding; jobId: string; nextId: string }) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [gap, setGap] = useState(initial?.gap ?? '')
  const [question, setQuestion] = useState(initial?.question ?? '')
  const [holder, setHolder] = useState(initial?.holder ?? '')
  const [support, setSupport] = useState<string[]>(initial?.support ?? [])
  const [conflict, setConflict] = useState<string[]>(initial?.conflict ?? [])
  const options = records.map(record => `${record.id} · ${record.name}`)
  const picker = (label: string, value: string[], set: (v: string[]) => void, empty: string) => <label>{label}<select value="" onChange={e => { if (e.target.value && !value.includes(e.target.value)) set([...value, e.target.value]) }}><option value="">{value.length ? 'Add another record…' : empty}</option>{options.filter(o => !value.includes(o)).map(o => <option key={o}>{o}</option>)}</select>{value.length > 0 && <span className="chip-row">{value.map(v => <span className="ref-chip" key={v}>{v}<button aria-label={`Remove ${v}`} onClick={() => set(value.filter(x => x !== v))}><X size={11} /></button></span>)}</span>}</label>
  return <div className="new-finding"><div className="new-finding-head"><strong>{initial ? 'Edit finding' : 'New finding'}</strong><button className="icon-button" aria-label="Close" onClick={onCancel}><X size={16} /></button></div>
    <label>Observation title<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="Describe what the records show" /></label>
    <label>Finding wording<textarea value={body} onChange={e => setBody(e.target.value)} placeholder="Write an observation grounded in the records. Leave conclusions out unless the evidence supports them." /></label>
    <div className="finding-edit-grid">{picker('Supporting records', support, setSupport, 'Choose a record')}{picker('Records that cut against it', conflict, setConflict, 'None identified')}</div>
    <label>Missing information<textarea value={gap} onChange={e => setGap(e.target.value)} placeholder="What isn’t in the records?" /></label>
    <div className="finding-edit-grid"><label>Question that would fill the gap<input value={question} onChange={e => setQuestion(e.target.value)} placeholder="What should be requested or confirmed?" /></label><label>Who holds that record<input value={holder} onChange={e => setHolder(e.target.value)} placeholder="e.g. Laboratory, property manager" /></label></div>
    <div className="new-finding-actions"><button className="button-secondary" onClick={onCancel}>Cancel</button><button className="button-primary" disabled={!title.trim()} onClick={() => onSave({ id: initial?.id ?? nextId, jobId, title: title.trim(), body: body.trim() || 'No description entered yet.', status: initial?.status ?? 'Not reviewed', support, conflict, gap: gap.trim(), question: question.trim(), holder: holder.trim() })}>{initial ? <Check size={14} /> : <Plus size={14} />}{initial ? 'Save changes' : 'Add finding'}</button></div></div>
}
function FindingsView({ findings, allFindings, setFindings, records, onOpenRecord, job, onEditJob, onSwitchJob, requested, toggleRequested, resolveFinding = id => id, resolveJob = id => id }: { resolveFinding?: (id: string) => string; resolveJob?: (id: string) => string; findings: Finding[]; allFindings: Finding[]; setFindings: (f: (all: Finding[]) => Finding[]) => void; records: RecordItem[]; onOpenRecord: (r: RecordItem) => void; job: Job; onEditJob: () => void; onSwitchJob: () => void; requested: string[]; toggleRequested: (id: string) => void }) {
  const [expanded, setExpanded] = useState<string | null>(findings[0]?.id ?? null)
  const [showNew, setShowNew] = useState(false)
  const [editingFinding, setEditingFinding] = useState<Finding | null>(null)
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [tab, setTab] = useState<'findings' | 'gaps'>('findings')
  const visibleFindings = statusFilter === 'All statuses' ? findings : findings.filter(finding => finding.status === statusFilter)
  const gaps = findings.filter(f => f.gap.trim())
  const nextId = findingId(Math.max(0, ...allFindings.map(f => idNumber(f.id))) + 1)
  return <><SectionHeading eyebrow={<JobEyebrow job={job} onSwitch={onSwitchJob} />} title="Findings & analysis" description="Each finding with the records that support it, the records that cut against it, and what’s missing." action={<><button className="button-secondary" onClick={onEditJob}>Edit job</button><button className="button-primary" onClick={() => { setEditingFinding(null); setShowNew(!showNew); setTab('findings') }}><Plus size={15} />Add finding</button></>} />
    <div className="analysis-banner"><ShieldCheck size={17} /><span><strong>The judgement stays with you.</strong> Status shows your review activity. It is not a determination about the building or anyone’s health.</span></div>
    <div className="segmented" role="tablist"><button role="tab" aria-selected={tab === 'findings'} className={tab === 'findings' ? 'on' : ''} onClick={() => setTab('findings')}>Findings <span>{findings.length}</span></button><button role="tab" aria-selected={tab === 'gaps'} className={tab === 'gaps' ? 'on' : ''} onClick={() => setTab('gaps')}>Missing evidence <span>{gaps.length}</span></button></div>
    {tab === 'findings' && <>
      {showNew && <NewFinding key={editingFinding?.id ?? 'new'} jobId={job.id} nextId={nextId} initial={editingFinding ?? undefined} records={records} onSave={draft => { const item = { ...draft, id: editingFinding ? resolveFinding(draft.id) : draft.id, jobId: resolveJob(draft.jobId) }; setFindings(all => editingFinding ? all.map(existing => existing.id === item.id ? item : existing) : [item, ...all]); setExpanded(item.id); setShowNew(false); setEditingFinding(null) }} onCancel={() => { setShowNew(false); setEditingFinding(null) }} />}
      <div className="findings-toolbar"><span>{findings.length} findings <i>·</i> {findings.filter(f => f.status === 'Verified against source').length} verified against source <i>·</i> {findings.filter(f => f.status === 'Needs clarification').length} need clarification</span><label className="filter-select-wrap"><Filter size={14} /><select aria-label="Filter findings by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option>All statuses</option>{FINDING_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label></div>
      <div className="finding-list">{visibleFindings.map(f => <article className={`finding-card ${expanded === f.id ? 'expanded' : ''}`} key={f.id}><button className="finding-header" onClick={() => setExpanded(expanded === f.id ? null : f.id)}><span className="finding-id">{f.id}</span><span className="finding-title-wrap"><strong>{f.title}</strong><small>{f.body.slice(0, 112)}{f.body.length > 112 ? '…' : ''}</small></span><Badge tone={statusClass(f.status)}>{f.status}</Badge><ChevronDown size={16} className="finding-chevron" /></button>{expanded === f.id && <div className="finding-content"><p className="finding-body">{f.body}</p><div className="evidence-columns"><EvidencePanel title="Supporting records" kind="support" refs={f.support} records={records} onOpen={onOpenRecord} /><EvidencePanel title="Records that cut against it" kind="conflict" refs={f.conflict} records={records} onOpen={onOpenRecord} /></div>{f.gap && <div className="gap-callout"><AlertCircle size={16} /><div><strong>Missing information</strong><p>{f.gap}</p>{f.question && <span>Question to resolve: {f.question}</span>}{f.holder && <span className="gap-holder">Next record holder: {f.holder}</span>}</div></div>}<div className="finding-footer"><span><ShieldCheck size={14} />Review status is set by you</span><button className="button-secondary" onClick={() => { setEditingFinding(f); setShowNew(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Edit finding</button><div><label htmlFor={`status-${f.id}`}>Update status</label><select id={`status-${f.id}`} value={f.status} onChange={e => setFindings(all => all.map(item => item.id === f.id ? { ...item, status: e.target.value } : item))}>{FINDING_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div></div></div>}</article>)}{visibleFindings.length === 0 && <div className="evidence-empty panel"><ShieldCheck size={16} /><strong>{findings.length ? 'No findings with this status' : 'No findings yet'}</strong><span>{findings.length ? 'Pick another status.' : 'Add a finding and link it to the records behind it.'}</span></div>}</div>
    </>}
    {tab === 'gaps' && <div className="gap-board">{gaps.map(f => { const isReq = requested.includes(f.id); return <article className={`gap-card ${isReq ? 'is-requested' : ''}`} key={f.id}><div className="gap-card-top"><code>gap · {f.id}</code><Badge tone={isReq ? 'status-green' : 'status-amber'}>{isReq ? 'Requested' : 'Open'}</Badge></div><h3>{f.gap}</h3><dl><div><dt>Question</dt><dd>{f.question || 'No question written yet.'}</dd></div><div><dt>Next record holder</dt><dd>{f.holder || 'Not named yet'}</dd></div><div><dt>Related finding</dt><dd>{f.title}</dd></div></dl><button className={isReq ? 'button-secondary' : 'button-primary'} onClick={() => toggleRequested(f.id)}>{isReq ? <><RotateCcw size={14} />Mark as open</> : <><Check size={14} />Mark as requested</>}</button></article> })}{gaps.length === 0 && <div className="evidence-empty panel"><CheckCircle2 size={16} /><strong>No missing evidence recorded</strong><span>Gaps you add to findings show up here with their questions.</span></div>}</div>}
    <div className="analysis-disclaimer"><LockKeyhole size={14} />No automated conclusions. Every finding and status needs your professional reading.</div></>
}

// ---------- report builder ----------
function ReportView({ jobRef = () => job.id, findings, records, onOpenRecord, job, profile, credits, addons, reviewed, setReviewed, onExport, onBuyCredits, onSwitchJob }: { jobRef?: () => string | null; findings: Finding[]; records: RecordItem[]; onOpenRecord: (r: RecordItem) => void; job: Job; profile: Profile; credits: number; addons: string[]; reviewed: string[]; setReviewed: (v: string[]) => void; onExport: (mode: 'professional' | 'free') => boolean | Promise<boolean>; onBuyCredits: () => void; onSwitchJob: () => void }) {
  const [activeSection, setActiveSection] = useState(REPORT_SECTIONS[0])
  const [scope, setScope] = useState('To organise the records received, document the chronology described in those records, and present source-linked observations, conflicts and information gaps for professional review.')
  const [limitations, setLimitations] = useState('This report is limited to the records listed in the source register. Missing dates, measurements, methods and confirmations stay identified as not provided. No independent site determination, clearance decision or health finding is made.')
  const [notes, setNotes] = useState('')
  const [printMode, setPrintMode] = useState<'professional' | 'free' | null>(null)
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const draftKey = `colosseum-draft-${job.id}`
  const [draft, setDraft] = useState<ReportDraft>(() => templateDraft(toDraftRequest(job, records, findings, profile.organization)))
  const [aiBusy, setAiBusy] = useState(false)
  const [aiNote, setAiNote] = useState('')
  useEffect(() => { try { const saved = localStorage.getItem(draftKey); if (saved) setDraft(JSON.parse(saved)) } catch { /* ignore */ } }, [draftKey])
  const saveDraft = (d: ReportDraft) => { setDraft(d); try { localStorage.setItem(draftKey, JSON.stringify(d)) } catch { /* ignore */ } }
  const draftWithAi = async () => {
    const ref = jobRef()
    if (!ref) { setAiNote('This job is still being saved. Try again in a moment.'); return }
    setAiBusy(true); setAiNote('')
    try {
      const res = await fetch('/api/report-draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toDraftRequest({ ...job, id: ref }, records, findings, profile.organization)) })
      const data = await res.json()
      if (data.draft) saveDraft(data.draft)
      setAiNote(data.note ?? (data.draft?.source === 'ai' ? 'Drafted from this job’s records. Read it through and edit anything that isn’t right.' : ''))
    } catch {
      saveDraft(templateDraft(toDraftRequest(job, records, findings, profile.organization)))
      setAiNote('Couldn’t reach the drafting service, so this is a template draft built from the job data.')
    } finally { setAiBusy(false) }
  }
  const events = buildEvents(records)
  const hasSampling = samplingPhases.every(p => records.some(r => r.id === p.record))
  const sections = hasSampling ? REPORT_SECTIONS : REPORT_SECTIONS.filter(s => s !== 'Sampling before, during & after')
  const verified = findings.filter(f => f.status === 'Verified against source').length
  const gaps = findings.filter(f => f.gap.trim())
  const doneCount = sections.filter(s => reviewed.includes(s)).length
  const allReviewed = doneCount === sections.length
  const branded = addons.includes('branding')
  const recordProfile = Object.entries(records.reduce<Record<string, number>>((acc, r) => { acc[r.type] = (acc[r.type] ?? 0) + 1; return acc }, {})).sort((a, b) => b[1] - a[1]).slice(0, 4)
  const largest = Math.max(1, ...recordProfile.map(([, c]) => c))
  const cited = findings.reduce((c, f) => c + f.support.length + f.conflict.length, 0)
  const stages = [
    { label: 'Input submitted', note: `${records.length} records for this job`, done: records.length > 0 },
    { label: 'Records organised', note: `${events.length} dated events · ${cited} source links`, done: records.length > 0 && findings.length > 0 },
    { label: 'Draft saved', note: 'Saved in this browser as you work', done: true },
    { label: 'Your review', note: `${doneCount} of ${sections.length} sections reviewed`, done: allReviewed },
  ]
  useEffect(() => {
    if (!printMode) return
    document.body.classList.add('rd-printing')
    const after = () => { document.body.classList.remove('rd-printing'); setPrintMode(null) }
    window.addEventListener('afterprint', after)
    const t = window.setTimeout(() => window.print(), 250)
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', after); document.body.classList.remove('rd-printing') }
  }, [printMode])
  const jumpToSection = (name: string) => { setActiveSection(name); document.getElementById(`report-${sections.indexOf(name)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const toggle = (name: string) => setReviewed(reviewed.includes(name) ? reviewed.filter(i => i !== name) : [...reviewed, name])
  const sourceLine = (reference: string) => { const record = records.find(item => item.id === refId(reference)); return record ? <button className="report-source-link" onClick={() => onOpenRecord(record)}><FileText size={13} />{reference}<ArrowUpRight size={13} /></button> : <span className="report-source-link unavailable"><FileText size={13} />{reference}</span> }
  const chapter = (name: string, title: string, sub: string, body: React.ReactNode) => { const i = sections.indexOf(name); if (i < 0) return null; const done = reviewed.includes(name); return <section className="report-chapter" id={`report-${i}`} key={name}><div className="report-chapter-heading"><span>{String(i + 1).padStart(2, '0')}</span><div><h2>{title}</h2><p>{sub}</p></div><button className={done ? 'section-review done' : 'section-review'} onClick={() => toggle(name)}>{done ? <Check size={13} /> : <ClipboardCheck size={13} />}{done ? 'Reviewed' : 'Mark reviewed'}</button></div>{body}</section> }
  const exportPro = () => { if (!credits || !allReviewed) return; void Promise.resolve(onExport('professional')).then(ok => { if (ok) setPrintMode('professional') }) }
  const doc = (mode: 'preview' | 'free' | 'professional') => <ReportDocument job={job} profile={profile} records={records} findings={findings} events={events} draft={draft} scope={scope} limitations={limitations} notes={notes} mode={mode} branded={branded} allReviewed={allReviewed} hasSampling={hasSampling} />
  const q = (t: string) => JSON.stringify(t)
  const pageCss = `@page { size: A4; margin: 20mm 16mm 18mm; @top-left { content: ${q(`${branded ? profile.organization : 'Colosseum'} · Evidence review report`)}; font: 600 8pt sans-serif; color: #0f172a; } @top-right { content: ${q(`${job.id}-ER01 · Rev ${printMode === 'professional' ? '0' : 'A'}`)}; font: 8pt sans-serif; color: #64748b; } @bottom-left { content: ${q(`${job.name} · ${printMode === 'professional' ? 'Confidential' : 'Draft for review, not issued'}`)}; font: 8pt sans-serif; color: #64748b; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt sans-serif; color: #64748b; } } @page :first { margin: 0; @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } }`
  return <div className={printMode === 'free' ? 'print-free' : printMode === 'professional' ? 'print-pro' : ''}>
    <SectionHeading eyebrow={<JobEyebrow job={job} onSwitch={onSwitchJob} />} title="Report builder" description="Review it before it goes anywhere. Check each section, then export a print-ready PDF." action={<><button className="button-secondary" onClick={() => { void Promise.resolve(onExport('free')).then(ok => { if (ok) setPrintMode('free') }) }}><FileText size={15} />Free draft (watermarked)</button><button className="button-primary" onClick={exportPro} disabled={!credits || !allReviewed} title={!credits ? PRICING_STATUS : !allReviewed ? 'Review every section first' : 'Exports a draft without the watermark'}>{credits ? <><FileCheck size={15} />Export draft without watermark</> : <><CreditCard size={15} />{NOT_YET_OPEN}</>}</button></>} />
    <div className="pipeline" aria-label="Report status">{stages.map((s, i) => <div key={s.label} className={`pipeline-step ${s.done ? 'done' : ''} ${!s.done && (i === 0 || stages[i - 1].done) ? 'current' : ''}`}><span className="pipeline-dot">{s.done ? <Check size={11} /> : i + 1}</span><strong>{s.label}</strong><small>{s.note}</small></div>)}<p className="pipeline-note">No automatic research or scientific validation is claimed. The report stays a draft until you’ve reviewed every section.</p></div>
    {!allReviewed && credits > 0 && <div className="analysis-banner"><ClipboardCheck size={17} /><span><strong>{sections.length - doneCount} section{sections.length - doneCount === 1 ? '' : 's'} left to review.</strong> The clean export unlocks when every section is marked reviewed. Free drafts can be exported any time with a watermark.</span></div>}
    {!credits && <div className="analysis-banner"><CreditCard size={17} /><span><strong>{PRICING_STATUS}</strong> Free drafts include a visible watermark. <button className="inline-link" onClick={onBuyCredits}>See pricing</button></span></div>}
    <div className="report-summary"><div><span>Records included</span><strong>{records.length}</strong></div><div><span>Findings verified</span><strong>{verified} <small>of {findings.length}</small></strong></div><div><span>Conflicting references</span><strong>{findings.reduce((c, f) => c + f.conflict.length, 0)}</strong></div><div><span>Open information gaps</span><strong>{gaps.length}</strong></div><div className="report-completeness"><span>Sections reviewed</span><strong>{doneCount} <small>of {sections.length}</small></strong><div className="progress-track"><span style={{ width: `${Math.round(doneCount / sections.length * 100)}%` }} /></div></div></div>
    <section className="report-at-glance" aria-label="Visual report overview"><div className="report-glance-heading"><div><span className="report-glance-kicker">EVIDENCE SNAPSHOT</span><h2>Report at a glance</h2><p>The records and chronology included in this draft.</p></div><span className="report-glance-reference">{cited} source links</span></div><div className="report-glance-grid"><div className="report-profile"><h3>Records by category</h3>{recordProfile.map(([type, count], index) => <div className="profile-row" key={type}><div><span>{type}</span><strong>{count}</strong></div><div className="profile-track"><span style={{ width: `${Math.max(8, count / largest * 100)}%` }} data-tone={index % 3} /></div></div>)}{recordProfile.length === 0 && <p className="report-glance-empty">No source records have been added.</p>}</div><div className="report-chronology"><h3>Documented chronology</h3><div className="chronology-track">{events.slice(0, 5).reverse().map(e => <div className="chronology-point" key={e.record.id}><span className={e.undated ? 'chronology-dot undated' : 'chronology-dot'} /><strong>{e.title}</strong><small>{e.undated ? 'Date not recorded' : e.date}</small><span className="chronology-ref">{e.record.id}</span></div>)}</div><div className="chronology-note"><span /> Dates come from the source records. Undated items stay unplaced.</div></div></div></section>
    <div className="report-tabs" role="tablist" aria-label="Report view"><button role="tab" aria-selected={tab === 'edit'} className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')}><PenLine size={15} />Edit & review</button><button role="tab" aria-selected={tab === 'preview'} className={tab === 'preview' ? 'on' : ''} onClick={() => setTab('preview')}><Eye size={15} />Report preview</button></div>
    {tab === 'preview' && <div className="report-preview-stage"><div className="report-preview-bar"><span>{NEUTRAL_REPORT_LINE} A4, ready for Save as PDF.</span><button className="button-secondary" onClick={() => { void Promise.resolve(onExport('free')).then(ok => { if (ok) setPrintMode('free') }) }}><FileText size={15} />Print free draft</button></div>{doc(credits ? 'preview' : 'free')}</div>}
    {tab === 'edit' && <div className="report-layout"><nav className="report-nav" aria-label="Report sections"><div className="report-nav-title">REPORT SECTIONS <span>{doneCount}/{sections.length}</span></div>{sections.map((name, index) => <button key={name} className={`${reviewed.includes(name) ? 'reviewed' : ''} ${activeSection === name ? 'active' : ''}`} onClick={() => jumpToSection(name)}><span className="section-number">{String(index + 1).padStart(2, '0')}</span>{name}{reviewed.includes(name) ? <CheckCircle2 size={14} className="section-check" /> : null}</button>)}<button className="mark-all" onClick={() => setReviewed(allReviewed ? [] : sections)}>{allReviewed ? 'Clear review marks' : 'Mark all reviewed'}</button></nav>
      <div className="report-paper">
        {(printMode === 'free' || (!credits && !printMode)) && <div className="report-watermark" aria-hidden="true">Generated with Colosseum · Free report</div>}
        <div className="paper-top"><div className="paper-brand">{branded ? <><span className="paper-org-mark">{profile.organization[0]}</span><span>{profile.organization.toUpperCase()} <small>EVIDENCE REPORT</small></span></> : <><ColosseumLogo className="paper-logo" /><span>COLOSSEUM <small>EVIDENCE REPORT</small></span></>}</div><Badge tone={printMode === 'professional' ? 'status-green' : 'status-amber'}>{printMode === 'professional' ? 'Reviewed · Draft' : 'Draft · Version A'}</Badge></div><div className="paper-rule" />
        <div className="paper-cover"><div className="paper-section-label">NEUTRAL EVIDENCE REPORT</div><h2>Evidence review report</h2><p className="paper-subtitle">A structured account of the records received, the events they document, and the observations reviewed.</p><div className="paper-fields"><div><span>Property</span><strong>{job.name}</strong></div><div><span>Job reference</span><strong>{job.id}</strong></div><div><span>Property address</span><strong>{job.address}</strong></div><div><span>Client</span><strong>{job.client}</strong></div><div><span>Incident date</span><strong>{job.incidentDate}</strong></div><div><span>Prepared by</span><strong>{profile.name}, {profile.role} · {profile.organization}</strong></div><div><span>Version status</span><strong>{allReviewed ? 'All sections reviewed' : 'Draft · For professional review'}</strong></div></div><div className="paper-disclaimer"><ShieldCheck size={15} /><span><strong>{NEUTRAL_REPORT_LINE}</strong> Colosseum organises the evidence. Interpretation and conclusions remain with the qualified reviewer.</span></div><h3>Report contents</h3><ol className="paper-contents">{sections.map((name, index) => <li key={name}><span>{name}</span><span>{String(index + 1).padStart(2, '0')}</span></li>)}</ol></div>
        {chapter('Job information', 'Job information', 'Details identifying the subject of this report.', <div className="paper-fields"><div><span>Property</span><strong>{job.name}</strong></div><div><span>Job reference</span><strong>{job.id}</strong></div><div><span>Property address</span><strong>{job.address}</strong></div><div><span>Client</span><strong>{job.client}</strong></div><div><span>Incident date</span><strong>{job.incidentDate}</strong></div><div><span>Description</span><strong>{job.description || 'Not entered'}</strong></div></div>)}
        {chapter('Executive summary', 'Executive summary', 'Summary, key observations and next steps. Drafted for you, checked by you.', <div className="ai-draft">
          <div className="ai-draft-head"><strong><Sparkles size={16} />Report narrative</strong><span className={`ai-source ${draft.source === 'ai' ? 'ai' : ''}`}>{draft.source === 'ai' ? `AI draft · ${draft.model} · ${draft.generatedAt}` : `Template draft · ${draft.generatedAt}`}</span><button className="ai-btn" onClick={draftWithAi} disabled={aiBusy}>{aiBusy ? <><Loader2 size={15} className="spin" />Drafting from {records.length} records…</> : <><Sparkles size={15} />{draft.source === 'ai' ? 'Redraft with AI' : 'Draft with AI'}</>}</button></div>
          {aiBusy ? <div className="ai-shimmer" /> : <textarea className="report-editor" aria-label="Executive summary" rows={8} value={draft.executiveSummary} onChange={e => saveDraft({ ...draft, executiveSummary: e.target.value })} />}
          {aiNote && <p className="ai-note">{aiNote}</p>}
          <p className="ai-subhead">Key observations</p>
          <ul className="ai-list">{draft.keyObservations.map((o, i) => <li key={i}><span>{o.text} <small>{o.refs.join(', ')}</small></span><button aria-label="Remove observation" onClick={() => saveDraft({ ...draft, keyObservations: draft.keyObservations.filter((_, j) => j !== i) })}><X size={14} /></button></li>)}</ul>
          <p className="ai-subhead">Next steps</p>
          <ul className="ai-list">{draft.nextSteps.map((st, i) => <li key={i}><span><b>{st.priority}</b> · {st.action} <em className="ai-holder">{st.holder}</em> <small>{st.refs.join(', ')}</small></span><button aria-label="Remove next step" onClick={() => saveDraft({ ...draft, nextSteps: draft.nextSteps.filter((_, j) => j !== i) })}><X size={14} /></button></li>)}</ul>
          <p className="ai-note">The draft only uses this job’s records and cites them. It never makes health, clearance or compliance calls. You review and sign it.</p>
        </div>)}
        {chapter('Scope & purpose', 'Scope & purpose', 'Editable scope, kept separate from source observations.', <><textarea className="report-editor" aria-label="Report scope and purpose" value={scope} onChange={e => setScope(e.target.value)} /><p className="report-editor-hint">Amend this to match the actual instruction and work completed.</p></>)}
        {chapter('Records reviewed', 'Records reviewed', `${records.length} records listed for this job.`, <div className="paper-records">{records.map(record => <button key={record.id} onClick={() => onOpenRecord(record)}><FileText size={15} /><span><strong>{record.name}</strong><small>{record.id} · {record.type} · {record.date} · {record.size}</small></span><ArrowUpRight size={13} /></button>)}</div>)}
        {chapter('Event timeline', 'Event timeline', 'Dates and events as stated in the source records.', <><div className="report-event-list">{events.map(e => <div className="report-event" key={e.record.id}><time>{e.undated ? 'Date not recorded' : `${e.date} · ${e.time}`}</time><div><h3>{e.title}</h3><p>{e.text}</p>{sourceLine(`${e.record.id} · Source record`)}</div></div>)}</div><p className="report-editor-hint">Undated records stay undated. Chronology is not inferred.</p></>)}
        {chapter('Sampling before, during & after', 'Sampling before, during & after', 'Raw counts as written on the worksheets. No thresholds applied.', <SamplingChart records={records} onOpenRecord={onOpenRecord} compact />)}
        {chapter('Findings', 'Findings & observations', 'Findings keep their review status and references.', <>{findings.map(f => <article className="paper-finding" key={f.id}><span>{f.id} · {f.status}</span><h3>{f.title}</h3><p>{f.body}</p><div className="report-reference-list"><strong>Supporting records</strong>{f.support.length ? f.support.map(r => <span key={r}>{sourceLine(r)}</span>) : <span>No source references linked.</span>}</div></article>)}{findings.length === 0 && <p className="report-editor-hint">No findings recorded for this job yet.</p>}</>)}
        {chapter('Evidence & inconsistencies', 'Evidence & inconsistencies', 'Records that support and records that cut against, shown apart.', <>{findings.filter(f => f.support.length || f.conflict.length).map(f => <article className="paper-finding" key={f.id}><span>{f.id} · {f.title}</span>{f.support.length > 0 && <div className="report-evidence-group"><strong>Supporting records</strong>{f.support.map(r => <span key={r}>{sourceLine(r)}</span>)}</div>}{f.conflict.length > 0 ? <div className="report-evidence-group conflict"><strong>Records that cut against it</strong>{f.conflict.map(r => <span key={r}>{sourceLine(r)}</span>)}</div> : <p>No conflicting record is linked to this finding.</p>}</article>)}</>)}
        {chapter('Missing information', 'Missing evidence & neutral next questions', 'Each gap with the question that would fill it and who holds the record.', <>{gaps.map(f => <article className="report-gap" key={f.id}><AlertCircle size={15} /><div><strong>{f.gap}</strong>{f.question && <p>Question: {f.question}</p>}{f.holder && <p>Next record holder: {f.holder}</p>}<small>Related finding · {f.id}</small></div></article>)}{gaps.length === 0 && <p className="report-editor-hint">No missing information recorded.</p>}</>)}
        {chapter('Limitations', 'Limitations', 'Editable limits of the records reviewed.', <><textarea className="report-editor" aria-label="Evidence limitations" value={limitations} onChange={e => setLimitations(e.target.value)} /><p className="report-editor-hint">Confirm these limits are accurate and complete before issue.</p></>)}
        {chapter('Reviewer notes', 'Reviewer commentary', 'Your own interpretation, kept visibly apart from the source record.', <><textarea className="professional-notes" aria-label="Reviewer commentary" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Add your commentary. This is reviewer commentary, not source evidence." /><p className="report-editor-hint">Commentary is never presented as an extracted fact.</p></>)}
        {chapter('Source register', 'Source register', 'Index of the original records cited in this report.', <div className="paper-records">{records.map(record => <button key={record.id} onClick={() => onOpenRecord(record)}><FileText size={15} /><span><strong>{record.id} · {record.name}</strong><small>{record.type} · {record.date} · {record.size} · {record.status}</small></span><ArrowUpRight size={13} /></button>)}</div>)}
        <div className="paper-disclaimer report-closing-note"><ShieldCheck size={15} /><span>Review the original records, confirm all wording, and make every professional determination yourself before issue.</span></div><div className="paper-footer"><span>{branded ? profile.organization : 'Colosseum'} · {job.id}</span><span>Confidential · {allReviewed ? 'Reviewed' : 'Draft for review'}</span><span>{NEUTRAL_REPORT_LINE}</span></div>
      </div></div>}
    {printMode && typeof document !== 'undefined' && createPortal(<div className="rd-print-portal"><style>{pageCss}</style>{doc(printMode)}</div>, document.body)}
    <div className="report-footnote"><LockKeyhole size={14} />Choose “Save as PDF” in the print dialog. Edits to scope, limits and notes stay on this page until you leave it.</div>
  </div>
}

// ---------- reports list ----------
function ReportsView({ jobs, exports, onBuild }: { jobs: Job[]; exports: ReportExport[]; onBuild: (job: Job) => void }) {
  return <><SectionHeading eyebrow="WORKSPACE" title="Reports" description="Drafts for each job and every export you’ve made." action={<button className="button-primary" onClick={() => onBuild(jobs[0])}><FileText size={15} />Open report builder</button>} />
    <div className="panel table-panel"><div className="table-head reports-table"><span>REPORT</span><span>JOB</span><span>DATE</span><span>STATUS</span><span /></div>
      {exports.map(ex => { const job = jobs.find(j => j.id === ex.jobId); return <button key={ex.id} className="table-row reports-table" onClick={() => job && onBuild(job)}><span><strong>Evidence review report</strong><small>{ex.jobId} · {ex.id}</small></span><span>{ex.jobName}</span><span>{ex.date}</span><span><Badge tone={ex.mode === 'professional' ? 'status-green' : 'status-amber'}>{ex.mode === 'professional' ? 'Clean draft' : 'Free · watermarked'}</Badge></span><ChevronRight size={15} /></button> })}
      {jobs.map(job => <button key={job.id} className="table-row reports-table" onClick={() => onBuild(job)}><span><strong>Working draft</strong><small>{job.id} · saved in this browser</small></span><span>{job.name}</span><span>{job.updated}</span><span><Badge tone="status-blue">Draft · Not issued</Badge></span><ChevronRight size={15} /></button>)}
    </div></>
}

// ---------- billing ----------
type Purchase = { id: string; name: string; price: number; credits: number; cadence?: string }
function BillingView({ credits, ledger, exports }: { credits: number; ledger: LedgerEntry[]; addons: string[]; onBuy: (p: Purchase) => void; exports: ReportExport[]; live?: boolean; onPortal?: () => void }) {
  const used = exports.filter(e => e.mode === 'professional').length
  return <><SectionHeading eyebrow="ACCOUNT" title="Billing & usage" description="What a report costs and what this workspace has exported." />
    <div className="billing-preview-notice"><LockKeyhole size={16} /><div><strong>{PRICING_STATUS}</strong><p>Nothing in this workspace can be bought yet. {GST_NOTE}</p></div></div>
    <div className="billing-cards">
      <section className="panel billing-balance"><span className="eyebrow">USAGE</span><h2>{exports.length} export{exports.length === 1 ? '' : 's'}</h2><p>{NEUTRAL_REPORT_LINE}</p><div className="billing-credit-row"><span>Clean drafts exported</span><strong>{used}</strong></div><div className="billing-credit-row"><span>Free drafts exported</span><strong>{exports.length - used}</strong></div>{credits > 0 && <div className="billing-credit-row"><span>Clean exports available</span><strong>{credits}</strong></div>}</section>
      <section className="panel billing-package"><span className="eyebrow">PER REPORT</span><div className="billing-price">A$660 <small>per report</small></div><p>A$440 for RestoreAssist customers.</p><ul><li><Check size={14} /> Includes the first finalised report and five revisions</li><li><Check size={14} /> {GST_NOTE}</li></ul><button className="button-primary" disabled aria-disabled="true"><CreditCard size={15} />{NOT_YET_OPEN}</button><small>{PRICE_LINE} {PRICING_STATUS}</small></section>
    </div>
    <div className="billing-history panel"><div className="panel-heading"><div><h2>Export history</h2><p>Every export recorded in this workspace</p></div></div>{ledger.length ? <div className="ledger">{ledger.map(l => <div className="ledger-row" key={l.id}><span className={`ledger-kind ${l.kind}`}>{l.kind === 'purchase' ? <Plus size={12} /> : l.kind === 'addon' ? <Sparkles size={12} /> : l.kind === 'refund' ? <RotateCcw size={12} /> : <FileCheck size={12} />}</span><span><strong>{l.label}</strong><small>{l.date}</small></span><span className={l.credits >= 0 ? 'credit-plus' : 'credit-minus'}>{l.credits > 0 ? `+${l.credits}` : l.credits || '—'} credits</span><span>{l.amount ? formatMoney(l.amount) : '—'}</span></div>)}</div> : <div className="billing-history-empty">No exports yet.</div>}</div></>
}
function CheckoutModal({ item, onClose, onConfirm }: { item: Purchase; onClose: () => void; onConfirm: () => void }) {
  const [state, setState] = useState<'review' | 'processing' | 'done'>('review')
  useEffect(() => { if (state !== 'processing') return; const t = window.setTimeout(() => { onConfirm(); setState('done') }, 1100); return () => window.clearTimeout(t) }, [state, onConfirm])
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && state !== 'processing') onClose() }}><section className="create-modal checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
    <div className="modal-header"><div><span className="eyebrow">DEMO CHECKOUT</span><h2 id="checkout-title">{state === 'done' ? 'You’re all set' : 'Confirm your order'}</h2><p>{state === 'done' ? (item.credits ? `${item.credits} credits are in your balance now.` : `${item.name} is active on your workspace.`) : 'This is a simulated checkout. In the live product this step is a secure card checkout.'}</p></div>{state !== 'processing' && <IconButton label="Close" onClick={onClose}><X size={18} /></IconButton>}</div>
    {state !== 'done' ? <><div className="checkout-line"><span><strong>{item.name}</strong><small>{item.credits ? `${item.credits} report credits · ${formatMoney(item.price / item.credits)} each` : item.cadence}</small></span><b>{formatMoney(item.price)}</b></div><div className="checkout-line total"><span>Total today</span><b>{formatMoney(item.price)}</b></div><p className="checkout-note"><LockKeyhole size={13} />No card details are collected in this demo and no payment is taken.</p><div className="create-actions"><button className="button-secondary" onClick={onClose} disabled={state === 'processing'}>Cancel</button><button className="button-primary" onClick={() => setState('processing')} disabled={state === 'processing'}>{state === 'processing' ? 'Processing…' : <>Complete demo purchase</>}</button></div></> : <div className="checkout-done"><CheckCircle2 size={34} /><button className="button-primary" onClick={onClose}>Back to workspace</button></div>}
  </section></div>
}

// ---------- settings ----------
function SettingsView({ profile, setProfile, onReset, account, onSignOut }: { profile: Profile; setProfile: (p: Profile) => void; onReset: () => void; account?: { email: string; name: string }; onSignOut?: (everywhere?: boolean) => void }) {
  const [draft, setDraft] = useState(profile)
  const [saved, setSaved] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const field = (key: keyof Profile, label: string) => <label>{label}<input value={draft[key]} onChange={e => { setDraft({ ...draft, [key]: e.target.value }); setSaved(false) }} /></label>
  return <><SectionHeading eyebrow="WORKSPACE" title="Settings" description="Your professional profile and workspace preferences." />
    <div className="settings-grid"><div className="panel settings-panel"><h2>Workspace profile</h2><p>Shown on report covers.</p>{field('organization', 'Organisation')}{field('name', 'Professional name')}{field('role', 'Role')}<button className="button-primary" onClick={() => { setProfile(draft); setSaved(true) }}>{saved ? <><Check size={14} />Saved</> : 'Save changes'}</button></div>
      <div className="panel settings-panel"><h2>Evidence & privacy</h2><p>How records are handled in this workspace.</p><div className="setting-line"><span><strong>Require source references</strong><small>Findings link back to source records.</small></span><span className="switch-on">On</span></div><div className="setting-line"><span><strong>Automated conclusions</strong><small>Colosseum never makes clearance or health determinations.</small></span><span className="switch-off">Off</span></div>{account ? <><div className="setting-line"><span><strong>Where your data is stored</strong><small>Jobs, records, files and findings are saved to your account database. Only people signed in to this workspace can open them.</small></span></div><div className="setting-line"><span><strong>Signed in as</strong><small>{account.email}</small></span><button className="button-secondary" onClick={() => onSignOut?.()}>Sign out</button></div><div className="setting-line"><span><strong>Sign out everywhere</strong><small>Ends every session on every device, including this one.</small></span><button className="button-secondary" onClick={() => onSignOut?.(true)}>Sign out all</button></div></> : <><div className="setting-line"><span><strong>Where this demo stores data</strong><small>Jobs and findings are saved in this browser only. Uploaded files are kept for this tab only.</small></span></div><div className="setting-line"><span><strong>Reset demo workspace</strong><small>Restore the sample jobs and clear purchases.</small></span>{confirmReset ? <span className="reset-confirm"><button className="button-secondary" onClick={() => setConfirmReset(false)}>Cancel</button><button className="button-primary danger" onClick={() => { onReset(); setConfirmReset(false) }}>Reset</button></span> : <button className="button-secondary" onClick={() => setConfirmReset(true)}><RotateCcw size={14} />Reset</button>}</div></>}</div></div>
    {account && <AccountSecurity />}</>
}

// ---------- modals ----------
function RecordModal({ record, onClose, onDelete, onToggleReviewed, organization }: { record: RecordItem; onClose: () => void; onDelete: () => void; onToggleReviewed: () => void; organization: string }) {
  const [confirm, setConfirm] = useState(false)
  const isImage = record.mime?.startsWith('image/')
  const isPdf = record.mime === 'application/pdf'
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="record-title">
    <div className="modal-header"><div><span className="eyebrow">SOURCE RECORD · {record.id}</span><h2 id="record-title">{record.name}</h2></div><IconButton label="Close document preview" onClick={onClose}><X size={18} /></IconButton></div>
    <div className="record-meta"><span><FileText size={14} />{record.type}</span><span><CalendarDays size={14} />{record.date}</span><span>{record.size}</span><Badge tone={statusClass(record.status)}>{record.status}</Badge></div>
    <div className="document-preview">{record.fileUrl && isImage ? <img className="uploaded-preview" src={record.fileUrl} alt={record.name} /> : record.fileUrl && isPdf ? <iframe className="uploaded-preview pdf" src={record.fileUrl} title={record.name} /> : <div className="document-sheet"><div className="document-sheet-head"><span>{organization.toUpperCase()}</span><small>{record.id} · SOURCE RECORD</small></div><div className="document-line long" /><div className="document-line medium" /><div className="document-highlight"><span>Referenced passage</span><p>{record.excerpt ?? `Record title: ${record.name}\nCategory: ${record.type}\nDate: ${record.date}\n\n${record.fileUrl === undefined && record.mime ? 'The original file was uploaded in an earlier browser session. Upload it again to preview it.' : 'No preview is available for this file type.'}`}</p><small>Excerpt for reference. Check it against the original record.</small></div><div className="document-line long" /><div className="document-line short" /><div className="document-line medium" /></div>}</div>
    <div className="modal-footer"><span><LockKeyhole size={13} />{record.fileUrl ? 'Preview from your device. The file is not sent anywhere.' : 'Fictional training record.'}</span><div className="modal-footer-actions">{confirm ? <><button className="button-secondary" onClick={() => setConfirm(false)}>Keep it</button><button className="button-primary danger" onClick={onDelete}><Trash2 size={14} />Confirm remove</button></> : <><button className="button-secondary" onClick={() => setConfirm(true)}>Remove</button><button className="button-secondary" onClick={onToggleReviewed}>{record.status === 'Reviewed' ? 'Mark needs review' : <><Check size={14} />Mark reviewed</>}</button><button className="button-primary" onClick={onClose}>Done</button></>}</div></div>
  </section></div>
}
function CreateJobModal({ onClose, onCreate, initial, newJobId }: { onClose: () => void; onCreate: (j: Job) => void; initial?: Job; newJobId?: string }) {
  const [name, setName] = useState(initial?.name ?? ''); const [address, setAddress] = useState(initial?.address ?? ''); const [client, setClient] = useState(initial?.client ?? '')
  const [incidentDate, setIncidentDate] = useState(() => { const d = new Date(initial?.incidentDate ?? ''); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  const [assigned, setAssigned] = useState(initial?.assigned ?? 'Alex Morgan'); const [description, setDescription] = useState(initial?.description ?? ''); const [status, setStatus] = useState(initial?.status ?? 'Evidence gathering')
  const pretty = incidentDate ? new Date(`${incidentDate}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not recorded'
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="create-title"><div className="modal-header"><div><span className="eyebrow">{initial ? 'JOB DETAILS' : 'NEW JOB'}</span><h2 id="create-title">{initial ? 'Edit job' : 'Create a job'}</h2><p>One job holds all the records for one property or incident.</p></div><IconButton label="Close" onClick={onClose}><X size={18} /></IconButton></div>
    <label>Job name<input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Riverside Apartments" /></label><label>Property address<input value={address} onChange={e => setAddress(e.target.value)} placeholder="Street, city, postcode" /></label><label>Client or property owner<input value={client} onChange={e => setClient(e.target.value)} placeholder="Client name" /></label><div className="finding-edit-grid"><label>Incident or first report date<input type="date" value={incidentDate} onChange={e => setIncidentDate(e.target.value)} /></label><label>Status<select value={status} onChange={e => setStatus(e.target.value)}><option>Evidence gathering</option><option>In review</option><option>Report draft</option></select></label></div><label>Assigned professional<input value={assigned} onChange={e => setAssigned(e.target.value)} placeholder="Professional name" /></label><label>Job description<textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g. Mould and indoor-air review after a reported leak" /></label>
    <div className="create-actions"><button className="button-secondary" onClick={onClose}>Cancel</button><button className="button-primary" disabled={!name.trim()} onClick={() => onCreate({ id: initial?.id ?? newJobId ?? nextJobId([], new Date().getFullYear()), name: name.trim(), address: address || 'Address not recorded', client: client || 'Client not recorded', incidentDate: pretty, assigned: assigned || 'Unassigned', description, status, updated: 'Just now' })}>{initial ? <Check size={15} /> : <Plus size={15} />}{initial ? 'Save changes' : 'Create job'}</button></div></section></div>
}
function HelpDrawer({ onClose, onGo, onReplay }: { onClose: () => void; onGo: (view: string) => void; onReplay: () => void }) {
  const steps = [
    ['Add the job’s records', 'Evidence library', 'Upload the leak report, moisture readings, lab results and work diaries.'],
    ['See before, during and after', 'Timeline', 'Every record lands on one timeline by its own date. Select chart points to open their source.'],
    ['Check each finding against its records', 'Findings & analysis', 'Link the records that support a finding and the ones that cut against it.'],
    ['See what’s missing', 'Findings & analysis', 'Each gap has the question that would fill it and who holds that record.'],
    ['Review it before it goes anywhere', 'Report builder', 'Mark each section reviewed, then export a draft report.'],
  ]
  return <div className="modal-backdrop drawer-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><aside className="help-drawer" role="dialog" aria-modal="true" aria-labelledby="help-title"><div className="modal-header"><div><span className="eyebrow">HELP</span><h2 id="help-title">How Colosseum works</h2><p>Five steps from a pile of records to one report you can explain.</p></div><IconButton label="Close help" onClick={onClose}><X size={18} /></IconButton></div>
    <ol className="help-steps">{steps.map(([title, view, text], i) => <li key={title}><span>{i + 1}</span><div><strong>{title}</strong><p>{text}</p><button className="text-link" onClick={() => { onGo(view); onClose() }}>Open {view} <ArrowRight size={13} /></button></div></li>)}</ol>
    <button className="button-secondary help-replay" onClick={onReplay}><RotateCcw size={14} />Replay workspace setup</button>
    <div className="help-keys"><Keyboard size={15} /><span><kbd>⌘</kbd> <kbd>K</kbd> search · <kbd>Esc</kbd> close windows</span></div>
    <div className="help-foot"><BookOpen size={15} /><span>What Colosseum does not do: decide whether a building is clear, make health findings, or guess numbers.</span></div>
  </aside></div>
}

// ---------- app ----------
const NO_RENAMES = emptyRenames()
export default function ColosseumApp({ account }: { account?: AccountBootstrap } = {}) {
  const live = !!account
  const demoStore = useStore()
  const accountStore = useAccountStore(account?.store ?? demoStore.store)
  const { store, update, reset, ready } = live ? accountStore : demoStore
  const saveState: SaveState = live ? accountStore.saveState : 'saved'
  const renames = live ? accountStore.renames : NO_RENAMES
  const jobRefFor = (id: string): string | null => live ? confirmedRef(accountStore.confirmed.jobs, renames, id) : id
  const { jobs, records, findings, credits, ledger, exports, addons, profile, selectedJobId, reviewed, requested, onboarded, checklistHidden, workTypes, progress } = store
  const mark = useCallback((key: string) => update(s => s.progress.includes(key) ? {} : { progress: [...s.progress, key] }), [update])
  const [workspaceEntered, setWorkspaceEntered] = useState(live)
  const [active, setActive] = useState(() => live && typeof window !== 'undefined' ? viewFor(window.location.pathname).view : 'Overview'); const [collapsed, setCollapsed] = useState(false); const [mobileNav, setMobileNav] = useState(false)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false); const [editingJob, setEditingJob] = useState<Job | null>(null); const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null)
  const [checkout, setCheckout] = useState<Purchase | null>(null); const [help, setHelp] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  const selectedJob = jobs.find(j => j.id === selectedJobId) ?? jobs[0]
  const jobRecords = useMemo(() => records.filter(r => r.jobId === selectedJob?.id), [records, selectedJob])
  const jobFindings = useMemo(() => findings.filter(f => f.jobId === selectedJob?.id), [findings, selectedJob])
  // An open record follows its record when a 409 renumbers it (UNI-3904).
  const selectedRecord = selectedRecordId === null ? null : records.find(r => r.id === resolveId(renames.records, selectedRecordId)) ?? null

  useEffect(() => { if (typeof window !== 'undefined' && window.location.hash === '#workspace') setWorkspaceEntered(true) }, [])
  useEffect(() => {
    if (!live) return
    const params = new URLSearchParams(window.location.search)
    const status = params.get('checkout'); const sessionId = params.get('session_id')
    if (!status) return
    window.history.replaceState(null, '', pathFor('Billing & usage'))
    setActive('Billing & usage')
    if (status === 'cancelled') { toast.info('Checkout cancelled', { description: 'Nothing was charged.' }); return }
    toast.loading('Confirming your payment…', { id: 'checkout' })
    if (sessionId) api<{ status: string; item: string; credits: number; billing: Pick<Store, 'credits' | 'ledger' | 'exports' | 'addons'> }>(`/api/billing/confirm?session_id=${encodeURIComponent(sessionId)}`)
      .then(res => {
        update(res.billing)
        if (res.status === 'paid') toast.success('Payment received', { id: 'checkout', description: res.credits ? `${res.credits} report credits added to your balance.` : `${res.item} is now active.` })
        else toast.info('Payment is processing', { id: 'checkout', description: 'Credits appear as soon as Stripe confirms it.' })
      })
      .catch(e => toast.error('Couldn’t confirm the payment', { id: 'checkout', description: (e as Error).message }))
  }, [live, update])
  // Signed-in workspace: every page has its own URL under /dashboard. Back and forward buttons work too.
  const jobFromUrl = useRef(live && typeof window !== 'undefined' ? viewFor(window.location.pathname).jobRef : undefined)
  useEffect(() => {
    if (!live) return
    const ref = jobFromUrl.current
    jobFromUrl.current = undefined
    if (!ref) return
    if (jobs.some(j => j.id === ref)) { if (ref !== selectedJobId) update({ selectedJobId: ref }) }
    else { toast.warning('Job not found', { description: `There’s no job ${ref} in this workspace.` }); setActive('Jobs') }
  }, [live]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!live || jobFromUrl.current) return
    const path = pathFor(active, selectedJob?.id)
    if (path !== window.location.pathname) window.history[viewFor(window.location.pathname).known ? 'pushState' : 'replaceState'](null, '', path + window.location.hash)
  }, [live, active, selectedJob?.id])
  useEffect(() => {
    if (!live) return
    const onPop = () => {
      const { view, jobRef } = viewFor(window.location.pathname)
      if (jobRef && jobs.some(j => j.id === jobRef)) update({ selectedJobId: jobRef })
      setActive(view); setMobileNav(false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [live, jobs, update])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus() }
      if (e.key === 'Escape') { setHelp(false); setSelectedRecordId(null); setCreating(false); setEditingJob(null); setMobileNav(false) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const activate = (name: string) => { if (live && name === 'Marketing site') { window.location.href = '/'; return } setActive(name); setMobileNav(false); window.scrollTo({ top: 0 }) }
  const openJob = (job: Job, view = 'Findings & analysis') => { update({ selectedJobId: job.id }); mark('job'); activate(view) }
  const touchJob = (id: string) => (s: Store) => s.jobs.map(j => j.id === id ? { ...j, updated: 'Just now' } : j)
  const upload = (files: FileList | null) => {
    if (!files || !selectedJob) return
    const list = Array.from(files)
    const next = nextRecordIds(accountStore.recordHigh.current, records, list.length)
    accountStore.recordHigh.current = next.high
    const added: RecordItem[] = list.map((f, i) => ({ id: next.ids[i], jobId: selectedJob.id, name: f.name, type: f.type.startsWith('image/') ? 'Photographs' : /csv|sheet|excel/.test(f.type) ? 'Moisture readings' : 'Other records', date: todayStamp(), size: f.size > 1024 * 1024 ? `${(f.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`, status: 'Needs review', fileUrl: URL.createObjectURL(f), mime: f.type }))
    update(s => ({ records: [...added, ...s.records], jobs: touchJob(selectedJob.id)(s) }))
    mark('upload')
    toast.success(`${list.length} record${list.length === 1 ? '' : 's'} added`, { description: `Saved to ${selectedJob.name}.` })
    if (live) { pendingUploads.current.push(...added.map((rec, i) => ({ id: rec.id, rec, file: list[i], jobId: rec.jobId }))); setUploadTick(t => t + 1) }
  }
  // Uploads wait until both their job and their record are confirmed, then go under the confirmed numbers (UNI-3904).
  const pendingUploads = useRef<{ id: string; rec: RecordItem; file: File; jobId: string }[]>([])
  // Uploads whose reply did not confirm them. The record is never removed for this; the file waits for a retry.
  const [failedUploads, setFailedUploads] = useState<{ id: string; rec: RecordItem; file: File; jobId: string }[]>([])
  const retryUploads = () => { pendingUploads.current.push(...failedUploads); setFailedUploads([]); setUploadTick(t => t + 1) }
  const [uploadTick, setUploadTick] = useState(0)
  useEffect(() => {
    if (!live || !pendingUploads.current.length) return
    const { ready, waiting } = splitUploads(pendingUploads.current, accountStore.confirmed, renames)
    pendingUploads.current = waiting
    ready.forEach(async ({ rec, file, jobRef, ref, key, id, jobId }) => {
      const form = new FormData(); form.append('file', file); form.append('ref', ref); form.append('jobRef', jobRef); form.append('key', key); form.append('type', rec.type); form.append('date', rec.date)
      try { const res = await api<{ fileUrl: string }>('/api/files', { method: 'POST', body: form }); update(st => ({ records: st.records.map(r => r.id === ref ? { ...r, fileUrl: res.fileUrl } : r) })) }
      catch (e) {
        if (uploadOutcome(e) === 'stored') { update(st => ({ records: st.records.map(r => r.id === ref ? { ...r, fileUrl: `/api/files/${encodeURIComponent(ref)}` } : r) })); return }
        setFailedUploads(f => [...f, { id, rec, file, jobId }])
        toast.error(`${rec.name}: upload not confirmed`, { description: `${(e as Error).message}. The record is kept. Use Retry in the Evidence library.` })
      }
    })
  }, [live, accountStore.confirmed, renames, uploadTick, update])
  const recordExport = async (mode: 'professional' | 'free'): Promise<boolean> => {
    if (live) {
      const jobRef = jobRefFor(selectedJob.id)
      if (!jobRef) { toast.error('This job is still being saved', { description: 'Try the export again in a moment.' }); return false }
      try {
        const res = await api<{ billing: Pick<Store, 'credits' | 'ledger' | 'exports' | 'addons'> }>('/api/reports/export', { method: 'POST', body: JSON.stringify({ jobRef, mode }) })
        update(res.billing); mark('export')
        toast.success(mode === 'professional' ? 'Clean draft ready' : 'Free draft ready', { description: `${mode === 'professional' ? '1 export used. ' : ''}Choose “Save as PDF” in the print window.` })
        return true
      } catch (e) { toast.error((e as { code?: string }).code === 'no_credits' ? 'No report credits left' : 'Export failed', { description: (e as Error).message }); if ((e as { code?: string }).code === 'no_credits') activate('Billing & usage'); return false }
    }
    const date = todayStamp()
    update(s => ({
      exports: [{ id: `RPT-${String(s.exports.length + 1).padStart(3, '0')}`, jobId: selectedJob.id, jobName: selectedJob.name, date, mode }, ...s.exports],
      credits: mode === 'professional' ? Math.max(0, s.credits - 1) : s.credits,
      ledger: mode === 'professional' ? [{ id: `L-${Date.now()}`, date, kind: 'export', label: `Report export · ${selectedJob.name}`, credits: -1 }, ...s.ledger] : s.ledger,
    }))
    mark('export')
    toast.success(mode === 'professional' ? 'Clean draft ready' : 'Free draft ready', { description: `${mode === 'professional' ? '1 export used. ' : ''}Choose “Save as PDF” in the print window.` })
    return true
  }
  const startCheckout = async (item: Purchase) => {
    if (!live) return setCheckout(item)
    toast.loading('Opening secure checkout…', { id: 'checkout' })
    try { const res = await api<{ url: string }>('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ itemId: item.id }) }); window.location.href = res.url }
    catch (e) { toast.error('Couldn’t start checkout', { id: 'checkout', description: (e as Error).message }) }
  }
  const openPortal = async () => { try { const res = await api<{ url: string }>('/api/billing/portal', { method: 'POST' }); window.location.href = res.url } catch (e) { toast.error('Couldn’t open the billing portal', { description: (e as Error).message }) } }
  const signOut = async (everywhere = false) => {
    toast.loading(everywhere ? 'Signing out of every device…' : 'Signing out…', { id: 'signout' })
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ everywhere }) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Please try again.')
      toast.flash({ tone: 'success', title: everywhere ? 'Signed out everywhere' : 'You’re signed out', description: everywhere ? 'Every device using this account has been signed out.' : 'See you next time.' })
      window.location.assign('/login')
    } catch (e) {
      toast.error('Couldn’t sign out', { id: 'signout', description: (e as Error).message })
    }
  }
  const confirmPurchase = useCallback(() => {
    if (!checkout) return
    const item = checkout
    const isAddon = !item.credits
    update(s => ({ credits: s.credits + item.credits, addons: isAddon ? Array.from(new Set([...s.addons, item.id])) : s.addons, ledger: [{ id: `L-${Date.now()}`, date: todayStamp(), kind: isAddon ? 'addon' : 'purchase', label: item.name, credits: item.credits, amount: item.price }, ...s.ledger] }))
  }, [checkout, update])

  if (!workspaceEntered || active === 'Marketing site') return <MarketingSite onEnterWorkspace={(view?: string) => { setWorkspaceEntered(true); setActive(view ?? 'Overview'); window.scrollTo({ top: 0 }) }} />

  const switchJob = () => activate('Jobs')
  const checklist: ChecklistItem[] = [
    { label: 'Set up your business', detail: `${profile.organization}${profile.state ? ` · ${profile.state}` : ''}`, done: onboarded, view: 'Settings' },
    { label: 'Open or create a job', detail: 'One job holds every record for one property or incident.', done: progress.includes('job'), view: 'Jobs' },
    { label: 'Upload a record', detail: 'Drop in a leak report, moisture readings, lab results or photos.', done: progress.includes('upload'), view: 'Evidence library' },
    { label: 'Check a finding against its records', detail: 'Add a finding or update its review status.', done: progress.includes('finding'), view: 'Findings & analysis' },
    { label: 'Chase a missing record', detail: 'Mark a gap as requested from whoever holds it.', done: progress.includes('gap'), view: 'Findings & analysis' },
    { label: 'Review every report section', detail: 'Nothing goes out until you’ve checked it.', done: progress.includes('review'), view: 'Report builder' },
    { label: 'Export your first report', detail: 'A free watermarked draft or a clean draft PDF.', done: progress.includes('export'), view: 'Report builder' },
  ]
  let content: React.ReactNode
  if (active === 'Jobs') content = <JobsView jobs={jobs} records={records} findings={findings} onOpenJob={job => openJob(job)} onCreate={() => setCreating(true)} search={search} setSearch={setSearch} />
  else if (active === 'Evidence library') content = <EvidenceView live={live} unconfirmed={failedUploads.length} onRetry={retryUploads} job={selectedJob} records={jobRecords} onUpload={upload} search={search} onOpen={r => setSelectedRecordId(r.id)} onSwitchJob={switchJob} />
  else if (active === 'Timeline') content = <TimelineView job={selectedJob} records={jobRecords} onOpen={r => setSelectedRecordId(r.id)} onSwitchJob={switchJob} />
  else if (active === 'Findings & analysis') content = <FindingsView key={originOf(renames.jobs, selectedJob.id)} resolveFinding={id => resolveId(renames.findings, id)} resolveJob={id => resolveId(renames.jobs, id)} findings={jobFindings} allFindings={findings} setFindings={fn => { update(s => ({ findings: fn(s.findings), jobs: touchJob(selectedJob.id)(s) })); mark('finding') }} records={jobRecords} onOpenRecord={r => setSelectedRecordId(r.id)} job={selectedJob} onEditJob={() => setEditingJob(selectedJob)} onSwitchJob={switchJob} requested={requested} toggleRequested={id => { mark('gap'); update(s => ({ requested: s.requested.includes(id) ? s.requested.filter(x => x !== id) : [...s.requested, id] })) }} />
  else if (active === 'Report builder') content = <ReportView key={originOf(renames.jobs, selectedJob.id)} jobRef={() => jobRefFor(selectedJob.id)} findings={jobFindings} records={jobRecords} onOpenRecord={r => setSelectedRecordId(r.id)} job={selectedJob} profile={profile} credits={credits} addons={addons} reviewed={reviewed[selectedJob.id] ?? []} setReviewed={v => { update(s => ({ reviewed: { ...s.reviewed, [selectedJob.id]: v } })); if (v.length >= REPORT_SECTIONS.length - 1) mark('review') }} onExport={recordExport} onBuyCredits={() => activate('Billing & usage')} onSwitchJob={switchJob} />
  else if (active === 'Reports') content = <ReportsView jobs={jobs} exports={exports} onBuild={job => openJob(job, 'Report builder')} />
  else if (active === 'Billing & usage') content = <BillingView credits={credits} ledger={ledger} addons={addons} onBuy={startCheckout} exports={exports} live={live} onPortal={openPortal} />
  else if (active === 'Settings') content = <SettingsView key={JSON.stringify(profile)} profile={profile} setProfile={p => update({ profile: p })} onReset={() => { reset(); toast.success('Demo workspace reset') }} account={account?.user} onSignOut={signOut} />
  else content = <Dashboard jobs={jobs} records={records} findings={findings} exports={exports} setActive={activate} onCreate={() => setCreating(true)} onOpenJob={openJob} search={search} profile={profile} credits={credits} selectedJob={selectedJob} reviewedCount={(reviewed[selectedJob.id] ?? []).length} gettingStarted={checklistHidden ? null : <GettingStarted items={checklist} onGo={activate} onHide={() => update({ checklistHidden: true })} />} />

  return <div className="app-shell">
    <Sidebar active={active} setActive={activate} collapsed={collapsed} setCollapsed={setCollapsed} jobCount={jobs.length} credits={credits} profile={profile} job={selectedJob} />
    <div className="app-main"><Topbar profile={profile} jobName={selectedJob.name} onNavigate={activate} search={search} setSearch={setSearch} onMenu={() => setMobileNav(!mobileNav)} active={active} onHelp={() => setHelp(true)} onAccount={() => activate('Settings')} searchRef={searchRef} /><main className="page-content" key={active}>{content}<footer className="app-footer"><span>Colosseum <i>·</i> Evidence reports for mould and indoor-air jobs</span><span>Records stay traceable to their source <ShieldCheck size={13} /></span></footer></main></div>
    {mobileNav && <div className="mobile-nav-backdrop" onClick={() => setMobileNav(false)}><div onClick={e => e.stopPropagation()}><Sidebar active={active} setActive={activate} collapsed={false} setCollapsed={setCollapsed} jobCount={jobs.length} credits={credits} profile={profile} job={selectedJob} /></div></div>}
    {creating && <CreateJobModal newJobId={nextJobId(jobs.map(j => j.id), new Date().getFullYear())} onClose={() => setCreating(false)} onCreate={j => { update(s => ({ jobs: [j, ...s.jobs], selectedJobId: j.id })); mark('job'); setCreating(false); activate('Evidence library'); toast.success(`${j.name} created`, { description: 'Add its records next.' }) }} />}
    {editingJob && <CreateJobModal initial={editingJob} onClose={() => setEditingJob(null)} onCreate={j => { const id = resolveId(renames.jobs, j.id); update(s => ({ jobs: s.jobs.map(item => item.id === id ? { ...j, id } : item) })); setEditingJob(null) }} />}
    {selectedRecord && <RecordModal record={selectedRecord} organization={profile.organization} onClose={() => setSelectedRecordId(null)} onToggleReviewed={() => update(s => ({ records: s.records.map(r => r.id === selectedRecord.id ? { ...r, status: r.status === 'Reviewed' ? 'Needs review' : 'Reviewed' } : r) }))} onDelete={() => { pendingUploads.current = dropUploadsFor(pendingUploads.current, renames, selectedRecord.id); setFailedUploads(f => dropUploadsFor(f, renames, selectedRecord.id)); update(s => ({ records: s.records.filter(r => r.id !== selectedRecord.id) })); setSelectedRecordId(null); toast.success(`${selectedRecord.name} removed`) }} />}
    {checkout && <CheckoutModal item={checkout} onClose={() => setCheckout(null)} onConfirm={confirmPurchase} />}
    {help && <HelpDrawer onClose={() => setHelp(false)} onGo={activate} onReplay={() => { setHelp(false); update({ onboarded: false }) }} />}
    {ready && !onboarded && <OnboardingFlow profile={profile} workTypes={workTypes} onSkip={() => update({ onboarded: true })} onFinish={(p, types, start) => { update({ profile: p, workTypes: types, onboarded: true, checklistHidden: false }); if (start === 'new') setCreating(true); else { update({ selectedJobId: initialJobs[0].id }); activate('Overview') } toast.success(`Welcome, ${p.name.split(' ')[0]}`, { description: 'Your workspace is ready.' }) }} />}
    {live && <div className={`save-pill ${saveState}`} role="status" aria-live="polite">{saveState === 'saving' ? <><Loader2 size={12} className="spin" />Saving</> : saveState === 'error' ? <><AlertCircle size={12} />Not saved, retrying</> : <><Check size={12} />Saved</>}</div>}
  </div>
}
