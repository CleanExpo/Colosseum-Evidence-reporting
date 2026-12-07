'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from '@/components/toast'
import {
  AlertCircle, ArrowDownUp, ArrowRight, ArrowUp, ArrowUpRight, Building2, Calculator, CreditCard, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, Clock,
  FileCheck, FileImage, FileText, FlaskConical, Gavel, HardHat, Home, Layers3, LockKeyhole, Mail, Menu, MinusCircle,
  Play, Plus, Search, ShieldCheck, Sparkles, Upload, Users, Wind, X,
} from 'lucide-react'
import { ColosseumLogo } from '@/components/brand'
import { SamplingChart } from '@/components/sampling-chart'
import { ADD_ONS, PRO_PACK, TOP_UPS, formatMoney, initialFindings, initialRecords } from '@/lib/demo-data'

type Enter = (view?: string) => void

// ---------- motion helpers ----------
function useReveal() {
  useEffect(() => {
    // Scroll-based rather than IntersectionObserver thresholds, so very tall blocks on phones still reveal.
    let pending = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'))
    let frame = 0
    const check = () => {
      frame = 0
      const limit = window.innerHeight * .92
      pending = pending.filter(el => { if (el.getBoundingClientRect().top < limit) { el.classList.add('in'); return false } return true })
      if (!pending.length) window.removeEventListener('scroll', onScroll)
    }
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(check) }
    check()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) window.cancelAnimationFrame(frame) }
  }, [])
}

const NAV_IDS = ['tour', 'fit', 'value', 'validate', 'pricing', 'onboarding', 'faq']
function useHeaderState() {
  const [state, setState] = useState({ progress: 0, scrolled: false, active: '' })
  useEffect(() => {
    let frame = 0
    const read = () => {
      frame = 0
      const h = document.documentElement
      let active = ''
      let best = -Infinity
      for (const id of NAV_IDS) { const el = document.getElementById(id); if (!el) continue; const top = el.getBoundingClientRect().top; if (top < window.innerHeight * .35 && top > best) { best = top; active = id } }
      setState({ progress: Math.min(1, h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)), scrolled: h.scrollTop > 24, active })
    }
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) window.cancelAnimationFrame(frame) }
  }, [])
  return state
}

const recordById = (id?: string) => initialRecords.find(r => r.id === id)

// ---------- hero ----------
function HeroVisual() {
  const [step, setStep] = useState(0)
  useEffect(() => { const t = window.setInterval(() => setStep(x => (x + 1) % 3), 3200); return () => window.clearInterval(t) }, [])
  const chips = [
    { icon: Sparkles, label: 'AI draft ready', meta: 'every line cites its record' },
    { icon: AlertCircle, label: 'Gap found', meta: 'Chain of custody · ask the lab' },
    { icon: CheckCircle2, label: 'Finding verified', meta: 'F-01 · DOC-015, DOC-016' },
  ]
  return <div className="hx-stage cx-rise" style={{ ['--d' as string]: 2 }} aria-label="Colosseum workspace preview">
    <div className="hx-glow" aria-hidden />
    <div className="hx-window">
      <div className="hx-bar"><i /><i /><i /><span><LockKeyhole size={11} />colosseum · Riverside Apartments · Timeline</span></div>
      <img src="/screens/timeline.webp" alt="The Colosseum timeline with before, during and after sampling for a sample job" width={1440} height={900} />
    </div>
    <div className="hx-report" aria-hidden>
      <div className="hx-report-band"><ColosseumLogo className="hx-report-logo" mono /><small>EVIDENCE REVIEW REPORT</small><b>Riverside Apartments</b><span>Bulimba QLD · CL-2025-041</span></div>
      <div className="hx-report-stats"><div><b>9</b><span>records</span></div><div><b>8</b><span>events</span></div><div><b>4</b><span>findings</span></div><div><b>4</b><span>gaps</span></div></div>
      <div className="hx-report-lines"><i /><i /><i style={{ width: '62%' }} /></div>
    </div>
    <div className="hx-chips" aria-live="polite">{chips.map((c, i) => { const I = c.icon; return <div key={c.label} className={`hx-chip ${i === step ? 'on' : ''}`}><span><I size={15} /></span><div><b>{c.label}</b><small>{c.meta}</small></div></div> })}</div>
  </div>
}


const SHOTS = [
  { id: 'overview', label: 'Overview', src: '/screens/overview.webp', url: 'app / overview', caption: <><b>Every job at a glance.</b> Records, findings and gaps per job, with your credits on the side.</> },
  { id: 'timeline', label: 'Timeline', src: '/screens/timeline.webp', url: 'app / timeline', caption: <><b>One timeline for the whole job.</b> Sampling before, during and after, linked to each record.</> },
  { id: 'findings', label: 'Findings & gaps', src: '/screens/findings.webp', url: 'app / findings', caption: <><b>Every finding points to its source.</b> Missing evidence is listed before someone else finds it.</> },
  { id: 'report', label: 'Report builder', src: '/screens/report.webp', url: 'app / report', caption: <><b>Review each section, then export.</b> A free watermarked draft, or a branded report for one credit.</> },
]
function Showcase({ onEnter }: { onEnter: Enter }) {
  const [tab, setTab] = useState(0)
  const [auto, setAuto] = useState(true)
  useEffect(() => { if (!auto) return; const t = window.setInterval(() => setTab(x => (x + 1) % SHOTS.length), 4800); return () => window.clearInterval(t) }, [auto])
  const shot = SHOTS[tab]
  return <section className="cx-showcase" aria-label="Inside the app">
    <div className="cx-wrap">
      <div className="cx-head" data-reveal><span className="cx-kicker">INSIDE THE APP</span><h2>The real workspace, <em>not a mock-up.</em></h2><p>These are screens from the live demo with a sample job loaded. Open it and click around yourself.</p></div>
      <div className="cx-shot-tabs" role="tablist" data-reveal>{SHOTS.map((s, i) => <button key={s.id} role="tab" aria-selected={i === tab} className={i === tab ? 'on' : ''} onClick={() => { setAuto(false); setTab(i) }}>{s.label}</button>)}</div>
      <div className="cx-shot-stage" data-reveal>
        <div className="cx-shot-frame">
          <div className="cx-shot-bar"><i /><i /><i /><span>colosseum · {shot.url}</span></div>
          <img key={shot.id} src={shot.src} alt={`${shot.label} screen of the Colosseum workspace`} width={1440} height={900} loading="lazy" />
        </div>
      </div>
      <p className="cx-shot-caption">{shot.caption} <button className="cx-link" onClick={() => onEnter()}>Open the live demo <ArrowRight size={13} /></button></p>
    </div>
  </section>
}

// ---------- tour demos ----------
function RecordsDemo() {
  const [added, setAdded] = useState(0)
  const [own, setOwn] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const sample = initialRecords.filter(r => r.jobId === 'CL-2025-041')
  useEffect(() => { if (added === 0 || added >= sample.length) return; const t = window.setTimeout(() => setAdded(a => a + 1), 160); return () => window.clearTimeout(t) }, [added, sample.length])
  const shown = sample.slice(0, added)
  const groups = shown.reduce<Record<string, number>>((acc, r) => { acc[r.type] = (acc[r.type] ?? 0) + 1; return acc }, {})
  return <div className="cx-demo">
    <div className={`cx-drop ${added ? 'used' : ''}`}>
      <Upload size={18} />
      <div><strong>{added ? `${shown.length + own.length} records in this job` : 'Drop the job’s records here'}</strong><span>Leak report · moisture readings · lab results · work diaries · photos</span></div>
      {!added ? <button className="cx-btn" onClick={() => setAdded(1)}><Play size={13} />Add the sample records</button> : <button className="cx-btn ghost" onClick={() => input.current?.click()}>Try your own file names</button>}
      <input ref={input} type="file" multiple hidden onChange={e => { setOwn(o => [...Array.from(e.target.files ?? []).map(f => f.name), ...o]); e.currentTarget.value = '' }} />
    </div>
    <div className="cx-buckets">{Object.entries(groups).map(([type, n]) => <span key={type} className="cx-bucket">{type}<b>{n}</b></span>)}{own.length > 0 && <span className="cx-bucket mine">Your files<b>{own.length}</b></span>}</div>
    <ul className="cx-record-list">{own.map(n => <li key={n} className="mine"><FileText size={14} /><span>{n}<small>Added from your device · stays on this page</small></span><em>Needs review</em></li>)}{shown.map(r => <li key={r.id}><FileText size={14} /><span>{r.name}<small>{r.id} · {r.date}</small></span><em className={r.status === 'Reviewed' ? 'ok' : ''}>{r.status}</em></li>)}</ul>
    {!added && <div className="cx-empty-hint">Click the button to watch a real job’s records land in one place.</div>}
  </div>
}

function TimelineDemo() {
  return <div className="cx-demo cx-demo-chart"><SamplingChart records={initialRecords} onOpenRecord={() => undefined} compact /></div>
}

function FindingDemo() {
  const f = initialFindings.find(x => x.id === 'F-02')!
  const [open, setOpen] = useState<string | null>(refIdOf(f.support[0]))
  const rec = recordById(open ?? undefined)
  return <div className="cx-demo">
    <div className="cx-finding"><div className="cx-finding-top"><code>{f.id}</code><span className="cx-pill amber">Under review</span></div><h4>{f.title}</h4><p>{f.body}</p>
      <div className="cx-refs"><div><small><Check size={11} /> SUPPORTS IT</small>{f.support.map(s => <button key={s} className={open === refIdOf(s) ? 'on' : ''} onClick={() => setOpen(refIdOf(s))}><FileText size={13} />{s}</button>)}</div><div className="against"><small><ArrowDownUp size={11} /> CUTS AGAINST IT</small>{f.conflict.map(s => <button key={s} className={open === refIdOf(s) ? 'on' : ''} onClick={() => setOpen(refIdOf(s))}><FileText size={13} />{s}</button>)}</div></div>
    </div>
    {rec && <div className="cx-excerpt" key={rec.id}><small>SOURCE EXCERPT · {rec.id} · {rec.name}</small><pre>{rec.excerpt}</pre><span>Fictional training record</span></div>}
  </div>
}
const refIdOf = (s: string) => s.match(/DOC-\d+/)?.[0] ?? null

function GapsDemo() {
  const gaps = initialFindings.filter(f => f.jobId === 'CL-2025-041' && f.gap)
  const [req, setReq] = useState<string[]>([])
  return <div className="cx-demo">
    <div className="cx-gap-head"><strong>Missing evidence & neutral next questions</strong><span>{req.length} of {gaps.length} requested</span></div>
    <div className="cx-gap-list">{gaps.map(g => { const on = req.includes(g.id); return <div key={g.id} className={`cx-gap ${on ? 'on' : ''}`}><code>gap · {g.id}</code><b>{g.gap}</b><p>Question: {g.question}</p><p className="holder">Next record holder: {g.holder}</p><button onClick={() => setReq(r => on ? r.filter(x => x !== g.id) : [...r, g.id])}>{on ? <><Check size={12} />Requested</> : 'Mark as requested'}</button></div> })}</div>
  </div>
}

function ReviewDemo() {
  const sections = ['Event timeline', 'Sampling before, during & after', 'Findings', 'Missing evidence', 'Limitations']
  const [done, setDone] = useState<string[]>([])
  const [exported, setExported] = useState(false)
  const all = done.length === sections.length
  const stages = ['Input submitted', 'Records organised', 'Draft saved', 'Your review']
  return <div className="cx-demo">
    <div className="cx-pipe">{stages.map((s, i) => { const ok = i < 3 || all; return <div key={s} className={ok ? 'ok' : 'now'}><span>{ok ? <Check size={11} /> : 4}</span>{s}</div> })}</div>
    <ul className="cx-checks">{sections.map(s => { const on = done.includes(s); return <li key={s}><button className={on ? 'on' : ''} onClick={() => { setExported(false); setDone(d => on ? d.filter(x => x !== s) : [...d, s]) }}><span>{on && <Check size={12} />}</span>{s}<em>{on ? 'Reviewed' : 'Mark reviewed'}</em></button></li> })}</ul>
    <div className="cx-export"><button className="cx-btn" disabled={!all} onClick={() => setExported(true)}><FileCheck size={14} />{all ? 'Export professional PDF · 1 credit' : `Review ${sections.length - done.length} more section${sections.length - done.length === 1 ? '' : 's'} to export`}</button>{exported && <span className="cx-stamp">Reviewed · ready to issue</span>}</div>
    <p className="cx-fine">No automatic research or scientific validation is claimed. It stays a draft until you’ve checked it.</p>
  </div>
}

const tourSteps = [
  { title: 'Add the job’s records', short: 'Add records', problem: 'Records arrive from techs, labs, owners and insurers, in every format, over weeks.', does: 'Puts every record for the job in one library, sorted by type and review state.', use: 'Drag in the leak report, WME readings, lab worksheets, drying logs and photos.', outcome: 'One place to answer “where’s the record for that?”', Demo: RecordsDemo },
  { title: 'See before, during and after', short: 'Timeline', problem: 'The order of events lives in your head and in file names.', does: 'Puts every record on one timeline by the date in the record itself. Undated records stay undated.', use: 'Open the timeline and the sampling chart. Click a point to see its source.', outcome: 'A chronology you can show, not just tell.', Demo: TimelineDemo },
  { title: 'Check each finding against its records', short: 'Findings', problem: 'A finding without its source is hard to defend when someone pushes back.', does: 'Links each finding to the records that support it and the ones that cut against it.', use: 'Write the finding, attach records, set your review status.', outcome: 'Every statement in the report has a reference behind it.', Demo: FindingDemo },
  { title: 'See what’s missing', short: 'Gaps', problem: 'Missing records get noticed at the end, or by the other side.', does: 'Lists each gap with the neutral question that would fill it and who holds that record.', use: 'Mark gaps as requested as you chase them.', outcome: 'You chase the right people early, and the report says plainly what wasn’t provided.', Demo: GapsDemo },
  { title: 'Review it before it goes anywhere', short: 'Review', problem: 'Reports go out with sections nobody re-read.', does: 'Keeps the report a draft until you’ve marked every section reviewed.', use: 'Tick each section, then export a print-ready PDF.', outcome: 'A report you can explain, line by line.', Demo: ReviewDemo },
]
function Tour({ onEnter }: { onEnter: Enter }) {
  const [step, setStep] = useState(0)
  const S = tourSteps[step]
  const ref = useRef<HTMLDivElement>(null)
  const go = (i: number) => setStep((i + tourSteps.length) % tourSteps.length)
  const views = ['Evidence library', 'Timeline', 'Findings & analysis', 'Findings & analysis', 'Report builder']
  return <div className="cx-tour" ref={ref} onKeyDown={e => { if (e.key === 'ArrowRight') go(step + 1); if (e.key === 'ArrowLeft') go(step - 1) }}>
    <div className="cx-tour-tabs" role="tablist" aria-label="Product tour steps">{tourSteps.map((t, i) => <button key={t.title} role="tab" aria-selected={i === step} className={i === step ? 'on' : i < step ? 'seen' : ''} onClick={() => setStep(i)}><span>{i + 1}</span><b>{t.short}</b></button>)}<i className="cx-tour-bar" style={{ width: `${(step + 1) / tourSteps.length * 100}%` }} /></div>
    <div className="cx-tour-body" key={step}>
      <div className="cx-tour-copy">
        <span className="cx-kicker">STEP {step + 1} OF 5</span>
        <h3>{S.title}</h3>
        <dl className="cx-pdo"><div><dt>The problem</dt><dd>{S.problem}</dd></div><div><dt>What Colosseum does</dt><dd>{S.does}</dd></div><div><dt>How you use it</dt><dd>{S.use}</dd></div><div className="outcome"><dt>What you get</dt><dd>{S.outcome}</dd></div></dl>
        <div className="cx-tour-nav"><button className="cx-btn ghost" onClick={() => go(step - 1)} aria-label="Previous step">←</button><button className="cx-btn" onClick={() => go(step + 1)}>{step === tourSteps.length - 1 ? 'Start again' : 'Next step'} <ArrowRight size={14} /></button><button className="cx-link" onClick={() => onEnter(views[step])}>Try this in the live demo <ArrowUpRight size={13} /></button></div>
      </div>
      <div className="cx-tour-demo"><div className="cx-window"><div className="cx-window-bar"><i /><i /><i /><span>Colosseum · Riverside Apartments</span></div><S.Demo /></div><small className="cx-caption">Real Colosseum screen · fictional training case</small></div>
    </div>
  </div>
}

// ---------- before / after ----------
const lanes = [
  { lane: 'Records', before: 'Spread across email threads, a shared drive and the tech’s phone.', after: 'One library per job, sorted by type, each with a review state.' },
  { lane: 'Chronology', before: 'Rebuilt by hand from file names and memory.', after: 'Built from the dates inside the records. Gaps in dates are shown, not guessed.' },
  { lane: 'Sampling', before: 'Lab sheets compared side by side in a spreadsheet.', after: 'Before, during and after on one chart, every point linked to its worksheet.' },
  { lane: 'Findings', before: 'Written in Word, references added at the end if there’s time.', after: 'Written with the supporting and conflicting records attached as you go.' },
  { lane: 'Missing info', before: 'Noticed late, often by the insurer or the other side.', after: 'Listed from day one, with the question and who to ask.' },
  { lane: 'The report', before: 'Formatted from scratch, sent before every section is re-read.', after: 'Laid out for you, and stays a draft until you’ve reviewed every section.' },
]
function BeforeAfter() {
  const [after, setAfter] = useState(true)
  return <div className="cx-ba">
    <div className="cx-switch" role="group" aria-label="Compare workflows"><button className={!after ? 'on' : ''} onClick={() => setAfter(false)}>Without Colosseum</button><button className={after ? 'on' : ''} onClick={() => setAfter(true)}>With Colosseum</button><i style={{ transform: after ? 'translateX(100%)' : 'none' }} /></div>
    <div className={`cx-lanes ${after ? 'after' : 'before'}`}>{lanes.map((l, i) => <div className="cx-lane" key={l.lane} style={{ transitionDelay: `${i * 40}ms` }}><span className="cx-lane-name">{l.lane}</span><span className="cx-lane-icon">{after ? <CheckCircle2 size={16} /> : <MinusCircle size={16} />}</span><p>{after ? l.after : l.before}</p></div>)}</div>
  </div>
}

// ---------- who it's for ----------
const audiences = [
  { icon: HardHat, name: 'Restoration contractors', records: ['Moisture maps', 'WME readings', 'Drying logs', 'Photos'], situation: 'You’ve dried out a water loss and the insurer wants to know it was dry before you closed up.', use: 'Load the moisture maps, WME readings and drying logs. The timeline shows the order of readings.', hand: 'A report that shows each reading, its date and its source.' },
  { icon: Wind, name: 'Mould remediators', records: ['Sampling worksheets', 'Trade diaries', 'Photos', 'Owner emails'], situation: 'Before, during and after sampling, and an owner asking why counts went up mid-job.', use: 'Put the worksheets on the sampling chart. Note trades on site as a record that cuts against a simple reading.', hand: 'An honest account of the counts, with no thresholds or clearance claims.' },
  { icon: FlaskConical, name: 'Indoor environmental consultants', records: ['Lab sheets', 'Field notes', 'Chain of custody', 'Client emails'], situation: 'Lab results, field notes and client complaints that don’t line up.', use: 'Link every finding to its lab sheet and list missing method or custody details as gaps.', hand: 'A neutral, source-linked report your client’s lawyer can follow.' },
  { icon: Building2, name: 'Builders & strata managers', records: ['Trade reports', 'Body corporate letters', 'Scopes of work', 'Photos'], situation: 'A defect claim with records from three trades and a body corporate.', use: 'Bring every party’s records into one job and see who still owes what.', hand: 'A clear list of what’s known, what conflicts and who to chase.' },
  { icon: Gavel, name: 'Insurance builders & assessors', records: ['Scopes of work', 'Assessor notes', 'Insurer emails', 'Photos'], situation: 'You need to explain a scope decision months later.', use: 'Keep the evidence behind each decision attached to it.', hand: 'A report that holds up when the claim is reviewed.' },
]
function Audiences() {
  const [i, setI] = useState(0)
  const [auto, setAuto] = useState(true)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!auto || paused) return
    const t = window.setTimeout(() => setI(n => (n + 1) % audiences.length), 7000)
    return () => window.clearTimeout(t)
  }, [i, auto, paused])
  const pick = (k: number) => { setAuto(false); setI((k + audiences.length) % audiences.length) }
  const A = audiences[i]
  const Icon = A.icon
  return <div className="au" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
    <div className="au-tabs" role="tablist" aria-label="Who it’s for">{audiences.map((a, k) => { const I = a.icon; return <button key={a.name} type="button" role="tab" aria-selected={k === i} className={`${k === i ? 'on' : ''}${k === i && auto && !paused ? ' run' : ''}`} onClick={() => pick(k)}>
      <span className="au-tab-n">{String(k + 1).padStart(2, '0')}</span>
      <span className="au-tab-ic"><I size={17} /></span>
      <span className="au-tab-t">{a.name}</span>
      <span className="au-tab-bar" aria-hidden><i /></span>
    </button> })}</div>
    <div className="au-panel" key={i} role="tabpanel">
      <div className="au-head">
        <span className="au-badge"><Icon size={24} /></span>
        <div><small>BUILT FOR</small><h3>{A.name}</h3></div>
        <div className="au-nav"><span>{String(i + 1).padStart(2, '0')} / {String(audiences.length).padStart(2, '0')}</span><button type="button" aria-label="Previous" onClick={() => pick(i - 1)}><ChevronLeft size={16} /></button><button type="button" aria-label="Next" onClick={() => pick(i + 1)}><ChevronRight size={16} /></button></div>
      </div>
      <ol className="au-flow">
        <li style={{ ['--d' as string]: 0 }}><span className="au-node">1</span><small>THE SITUATION</small><p>{A.situation}</p></li>
        <li style={{ ['--d' as string]: 1 }}><span className="au-node">2</span><small>HOW YOU’D USE IT</small><p>{A.use}</p></li>
        <li className="au-out" style={{ ['--d' as string]: 2 }}><span className="au-node"><Check size={13} /></span><small>WHAT YOU HAND OVER</small>
          <div className="au-doc"><div className="au-doc-top"><FileCheck size={14} />Evidence report</div><p>{A.hand}</p><div className="au-doc-lines"><i /><i /><i /></div></div>
        </li>
      </ol>
      <div className="au-recs"><span>Records you’d bring</span>{A.records.map(r => <em key={r}><FileText size={13} />{r}</em>)}</div>
    </div>
  </div>
}

// ---------- value calculator ----------
function ValueCalc() {
  const [reports, setReports] = useState(8)
  const [hours, setHours] = useState(3)
  const [rate, setRate] = useState(85)
  const [saving, setSaving] = useState(30)
  const perReport = PRO_PACK.price / PRO_PACK.credits
  const today = reports * hours
  const back = today * saving / 100
  const value = back * rate
  const cost = reports * perReport
  const net = value - cost
  const max = Math.max(value, cost, 1)
  const slider = (label: string, value: number, set: (n: number) => void, min: number, max: number, step: number, fmt: (n: number) => string, hint?: string) => <label className="cx-slider"><span>{label}<b>{fmt(value)}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={e => set(Number(e.target.value))} style={{ ['--v' as string]: `${(value - min) / (max - min) * 100}%` }} />{hint && <small>{hint}</small>}</label>
  return <div className="cx-calc">
    <div className="cx-calc-inputs">
      {slider('Reports you write a month', reports, setReports, 1, 60, 1, n => String(n))}
      {slider('Hours to pull each report together today', hours, setHours, .5, 12, .5, n => `${n} h`, 'Collecting records, building the timeline, cross-checking, formatting.')}
      {slider('Your hourly cost', rate, setRate, 40, 250, 5, n => `${formatMoney(n)}/h`)}
      {slider('Time you think you’d save', saving, setSaving, 0, 80, 5, n => `${n}%`, 'Your guess. We don’t publish a typical figure because there’s no verified data yet.')}
    </div>
    <div className="cx-calc-out">
      <div className="cx-calc-big"><small>HOURS BACK A MONTH</small><strong>{back.toFixed(1)}<span> h</span></strong><em>of {today.toFixed(1)} h you spend today</em></div>
      <div className="cx-bars"><div><span>Value of that time</span><i style={{ width: `${value / max * 100}%` }} /><b>{formatMoney(Math.round(value))}</b></div><div className="cost"><span>Report credits used</span><i style={{ width: `${cost / max * 100}%` }} /><b>{formatMoney(Math.round(cost * 100) / 100)}</b></div></div>
      <div className={`cx-net ${net >= 0 ? 'pos' : 'neg'}`}><span>Difference each month</span><b>{net >= 0 ? '+' : '−'}{formatMoney(Math.abs(Math.round(net)))}</b></div>
      <p className="cx-fine"><Calculator size={12} /> Illustrative estimate built only from the numbers you entered. Credits cost {formatMoney(perReport)} per report in the {formatMoney(PRO_PACK.price)} pack. Not a quote or a promise of savings.</p>
    </div>
  </div>
}

// ---------- visualise ----------
function Visualise() {
  const [biz, setBiz] = useState('')
  const [job, setJob] = useState('')
  const [pro, setPro] = useState(true)
  const [brand, setBrand] = useState(false)
  const name = biz.trim() || 'Your business'
  return <div className="cx-vis">
    <div className="cx-vis-form">
      <label>Your business name<input value={biz} onChange={e => setBiz(e.target.value)} placeholder="e.g. Southern Cross Restoration" /></label>
      <label>A recent job<input value={job} onChange={e => setJob(e.target.value)} placeholder="e.g. 12 Ocean St, Burleigh Heads QLD" /></label>
      <div className="cx-vis-toggles"><button className={pro ? 'on' : ''} onClick={() => setPro(!pro)}><span />Professional export (no watermark)</button><button className={brand ? 'on' : ''} onClick={() => setBrand(!brand)}><span />Branding add-on (your letterhead)</button></div>
      <p className="cx-fine">Nothing you type here leaves this page.</p>
    </div>
    <div className="cx-vis-paper"><div className="cx-paper">
      <div className="cx-paper-top">{brand ? <><span className="cx-paper-org">{name[0]?.toUpperCase()}</span><b>{name.toUpperCase()}</b></> : <><ColosseumLogo className="cx-paper-logo" /><b>COLOSSEUM</b></>}<em>{pro ? 'Reviewed · For issue' : 'Draft'}</em></div>
      <div className="cx-paper-rule" />
      <small className="cx-paper-kicker">{(job.trim() || 'Your next job').toUpperCase()}</small>
      <strong>Evidence review report</strong>
      <p>Prepared by {name}</p>
      <div className="cx-paper-grid"><span>Records reviewed<b>18</b></span><span>Findings<b>6</b></span><span>Open gaps<b>3</b></span></div>
      <ol><li>Event timeline</li><li>Sampling before, during & after</li><li>Findings & observations</li><li>Missing evidence & next questions</li><li>Limitations</li><li>Source register</li></ol>
      {!pro && <div className="cx-paper-wm">Generated with Colosseum · Free report</div>}
    </div></div>
  </div>
}

const addOnIcons: Record<string, typeof FileImage> = { branding: FileImage, seat: Users, onboarding: ClipboardCheck, priority: Mail }
function AddOnBuilder() {
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (id: string) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id])
  const chosen = ADD_ONS.filter(a => picked.includes(a.id))
  const today = PRO_PACK.price + chosen.filter(a => a.cadence === 'one-time').reduce((n, a) => n + a.price, 0)
  const monthly = chosen.filter(a => a.cadence !== 'one-time').reduce((n, a) => n + a.price, 0)
  return <div className="ad" data-reveal>
    <div className="ad-head">
      <div><span className="cx-kicker">ADD-ONS</span><h3>Shape it around your team</h3><p>Optional extras. Tap any to see what your setup would cost. You can add them later from Billing.</p></div>
    </div>
    <div className="ad-grid">{ADD_ONS.map(a => {
      const Icon = addOnIcons[a.id] ?? Sparkles
      const on = picked.includes(a.id)
      const monthlyCadence = a.cadence !== 'one-time'
      return <button type="button" key={a.id} className={`ad-card${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(a.id)}>
        <span className="ad-top"><span className="ad-ic"><Icon size={18} /></span><span className={`ad-pill${monthlyCadence ? ' m' : ''}`}>{monthlyCadence ? 'Monthly' : 'One-time'}</span></span>
        <strong>{a.name}</strong>
        <p>{a.detail}</p>
        <span className="ad-foot"><span className="ad-price">{formatMoney(a.price)}{monthlyCadence && <small>/month</small>}</span><span className="ad-check">{on ? <><Check size={14} />Added</> : <>Add</>}</span></span>
      </button>
    })}</div>
    <div className="ad-sum" aria-live="polite">
      <div className="ad-sum-line"><span>Report pack</span><b>{formatMoney(PRO_PACK.price)}</b></div>
      {chosen.map(a => <div className="ad-sum-line add" key={a.id}><span>{a.name}</span><b>+{formatMoney(a.price)}{a.cadence !== 'one-time' ? '/mo' : ''}</b></div>)}
      <div className="ad-sum-total"><div><small>Today</small><b>{formatMoney(today)}</b></div><div><small>Then monthly</small><b>{monthly ? formatMoney(monthly) : 'A$0'}</b></div></div>
      <p>An estimate to help you plan. Nothing is charged here.</p>
    </div>
  </div>
}

// ---------- pricing ----------
function Pricing({ onEnter }: { onEnter: Enter }) {
  return <>
    <div className="cx-price-grid">
      <article className="cx-plan" data-reveal><small>FREE</small><div className="cx-amount">{formatMoney(0)}<span>to explore</span></div><p>Use every feature on real jobs. Exports carry a Colosseum watermark.</p><ul><li><Check size={14} />Unlimited jobs and records</li><li><Check size={14} />Timeline, sampling chart, findings, gaps</li><li><Check size={14} />Watermarked report drafts</li></ul><button className="cx-btn ghost wide" onClick={() => onEnter()}><Play size={15} />Open the live demo</button></article>
      <article className="cx-plan featured" data-reveal><span className="cx-flag">Most restorers start here</span><small>PROFESSIONAL REPORT PACK</small><div className="cx-amount">{formatMoney(PRO_PACK.price)}<span>for {PRO_PACK.credits} reports</span></div><p>{formatMoney(PRO_PACK.price / PRO_PACK.credits)} per report. Pay once. No subscription.</p><ul><li><Check size={14} />{PRO_PACK.credits} watermark-free professional exports</li><li><Check size={14} />A credit is used only when an export completes</li><li><Check size={14} />Credit balance and history in your account</li><li><Check size={14} />Email support</li></ul><button className="cx-btn wide" onClick={() => onEnter('Billing & usage')}>See checkout in the demo <ArrowRight size={14} /></button></article>
      <article className="cx-plan" data-reveal><small>TOP-UPS</small><div className="cx-topups">{TOP_UPS.map(t => <div key={t.id}><span>{t.name}<small>{formatMoney(t.price / t.credits)} per report</small></span><b>{formatMoney(t.price)}</b></div>)}</div><p>For when you run low between packs. The {PRO_PACK.credits}-report pack is the better rate.</p></article>
    </div>
    <AddOnBuilder />
    <div className="inc" data-reveal>
      <div className="inc-col yes">
        <div className="inc-head"><span className="inc-ic"><CheckCircle2 size={18} /></span><div><h4>Included with every account</h4><small>Free plan and paid packs alike</small></div></div>
        <ul>{['The full workspace: library, timeline, sampling chart, findings, gaps, report builder', 'Watermarked drafts at no cost, as many as you like', 'Report layout with source register and limitations', 'Email support'].map(t => <li key={t}><Check size={14} />{t}</li>)}</ul>
      </div>
      <div className="inc-col no">
        <div className="inc-head"><span className="inc-ic"><MinusCircle size={18} /></span><div><h4>Not included</h4><small>This stays with you and your professionals</small></div></div>
        <ul>{['Site inspections, sampling or lab analysis', 'Clearance decisions, health findings or compliance sign-off', 'Legal or insurance advice', 'Writing your professional opinion for you'].map(t => <li key={t}><X size={14} />{t}</li>)}</ul>
      </div>
    </div>
    <p className="cx-fine center">All prices in Australian dollars. Pay by card. Checkout in the demo is simulated.</p>
  </>
}

// ---------- onboarding timeline ----------
const onboarding = [
  { when: 'Day 1', time: '10 min', title: 'Set up your workspace', icon: Building2, you: 'Enter your business name, state and the kinds of jobs you do.', we: 'Your workspace and report cover are ready straight away. Credits land the moment you buy.' },
  { when: 'Day 1', time: '30–60 min', title: 'Load your first real job', icon: Upload, you: 'Pick a recent mould or water job and drag in its records.', we: 'Records are sorted by type and placed on the timeline by their own dates. Add the assisted first job if you want us on the call.' },
  { when: 'Days 2–5', time: 'As the job runs', title: 'Work the findings and gaps', icon: Layers3, you: 'Write findings, attach the records behind them, and chase each gap’s record holder.', we: 'Every finding, conflict and open question stays in one place, so nothing gets lost between visits.' },
  { when: 'End of week 1', time: '20 min', title: 'Review and export your first report', icon: FileCheck, you: 'Export a free draft to check the layout, review every section, then export the professional PDF.', we: 'One credit is used only once the export completes.' },
  { when: 'Weeks 2–4', time: 'Ongoing', title: 'Make it how your team works', icon: Users, you: 'Use it on every new job. Add team seats and your own letterhead if you need them.', we: 'Email support in AEST business hours, and a check-in after your first five reports.' },
]
function Onboarding() {
  const [i, setI] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const go = (n: number) => setI(Math.max(0, Math.min(onboarding.length - 1, n)))
  useEffect(() => {
    const t = track.current; const on = t?.querySelector<HTMLElement>('.ob-stop.on')
    if (t && on && t.scrollWidth > t.clientWidth) t.scrollTo({ left: on.offsetLeft - (t.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' })
  }, [i])
  const S = onboarding[i]
  const Icon = S.icon
  const last = i === onboarding.length - 1
  return <div className="ob">
    <div className="ob-track" ref={track} data-reveal style={{ ['--p' as string]: i / (onboarding.length - 1) }}>
      <span className="ob-rail" aria-hidden><i /></span>
      {onboarding.map((o, k) => { const I = o.icon; return <button key={o.title} type="button" className={`ob-stop${k === i ? ' on' : ''}${k < i ? ' done' : ''}`} aria-current={k === i ? 'step' : undefined} onClick={() => go(k)}>
        <span className="ob-node">{k < i ? <Check size={16} /> : <I size={17} />}</span>
        <span className="ob-when">{o.when}</span>
        <span className="ob-t">{o.title}</span>
      </button> })}
    </div>
    <div className="ob-body">
      <article className="ob-stage" key={i} data-reveal>
        <div className="ob-stage-head">
          <span className="ob-num">{String(i + 1).padStart(2, '0')}</span>
          <div>
            <div className="ob-meta"><span className="ob-chip"><Clock size={13} />{S.time}</span><span className="ob-chip soft">{S.when}</span></div>
            <h3>{S.title}</h3>
          </div>
          <span className="ob-stage-ic"><Icon size={22} /></span>
        </div>
        <div className="ob-lanes">
          <div className="ob-lane"><span className="ob-who you">You</span><p>{S.you}</p></div>
          <div className="ob-lane us"><span className="ob-who"><ColosseumLogo className="ob-logo" />Colosseum</span><p>{S.we}</p></div>
        </div>
        <div className="ob-foot">
          <span className="ob-count">Step {i + 1} of {onboarding.length}</span>
          <div className="ob-dots" aria-hidden>{onboarding.map((_, k) => <i key={k} className={k === i ? 'on' : k < i ? 'done' : ''} />)}</div>
          <div className="ob-btns">
            <button type="button" className="cx-btn ghost small" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous step"><ChevronLeft size={15} /></button>
            {last ? <a className="cx-btn small" href="/register">Start your first week <ArrowRight size={14} /></a> : <button type="button" className="cx-btn small" onClick={() => go(i + 1)}>Next step <ArrowRight size={14} /></button>}
          </div>
        </div>
      </article>
      <aside className="ob-side cx-dark" data-reveal>
        <h4>What you’ll need</h4>
        <ul><li><FileText size={15} />The records for one recent job, in any format</li><li><Home size={15} />Your business name for report covers</li><li><Users size={15} />The person who signs off reports</li><li><ShieldCheck size={15} />Your own professional judgement. Colosseum doesn’t replace it.</li></ul>
        <h4>After you buy</h4>
        <ul><li><CreditCard size={15} />Credits appear in your balance straight away</li><li><Mail size={15} />A receipt by email</li><li><ClipboardCheck size={15} />A getting-started checklist inside the workspace</li></ul>
        <p>Timings are a suggested plan for a typical first week, not a guarantee.</p>
      </aside>
    </div>
  </div>
}

// ---------- FAQ ----------
type FaqCat = 'product' | 'billing' | 'data'
const faqs: { q: string; a: string; cat: FaqCat }[] = [
  { cat: 'product', q: 'Does Colosseum tell me if a building is clear?', a: 'No. It doesn’t decide whether a building is clear, make health findings or guess numbers. It organises the evidence. The judgement stays with you.' },
  { cat: 'product', q: 'Is it IICRC S500 or S520 compliant?', a: 'Colosseum isn’t certified against any standard and doesn’t check compliance. It’s built to sit alongside the workflow your team already follows, including IICRC-based processes, by keeping your records, chronology and gaps in order.' },
  { cat: 'product', q: 'What records can I upload?', a: 'PDF, Word, Excel or CSV, and JPG or PNG photos. Leak reports, moisture maps, WME and RH readings, lab worksheets, drying logs, scopes of work and insurer emails all work.' },
  { cat: 'product', q: 'What if a record has no date?', a: 'It stays undated. Colosseum never guesses dates. The record is listed with “date not recorded” so the gap is visible.' },
  { cat: 'billing', q: 'How do credits work?', a: `One credit is one watermark-free professional report export. The pack is ${formatMoney(PRO_PACK.price)} for ${PRO_PACK.credits} credits. A credit is used only when an export completes. Free watermarked drafts never use credits.` },
  { cat: 'billing', q: 'Is there a subscription?', a: 'No. Credit packs are a one-time payment. Only the optional team seat and priority support add-ons are monthly.' },
  { cat: 'data', q: 'Where is my data stored?', a: 'The live demo keeps everything in your own browser. With an account, your jobs, records and files are stored in your private workspace database and only people signed in to your workspace can open them. Hosting location and retention terms are set when the product is deployed.' },
  { cat: 'data', q: 'Can my team use it?', a: 'Yes, with the extra seat add-on. Seats share the same jobs and credit balance.' },
]
const faqCats: { id: 'all' | FaqCat; label: string }[] = [
  { id: 'all', label: 'All questions' }, { id: 'product', label: 'Product' }, { id: 'billing', label: 'Credits & billing' }, { id: 'data', label: 'Data & team' },
]

function FaqSection({ onEnter }: { onEnter: Enter }) {
  const [cat, setCat] = useState<'all' | FaqCat>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(faqs[0].q)
  const q = query.trim().toLowerCase()
  const list = faqs.map((f, i) => ({ ...f, n: i + 1 })).filter(f => (cat === 'all' || f.cat === cat) && (!q || (f.q + ' ' + f.a).toLowerCase().includes(q)))
  const count = (id: 'all' | FaqCat) => id === 'all' ? faqs.length : faqs.filter(f => f.cat === id).length
  return <div className="fq">
    <aside className="fq-side" data-reveal>
      <span className="cx-kicker">QUESTIONS</span>
      <h2>Straight answers <em>before you sign.</em></h2>
      <p>The things restorers ask us most, answered plainly.</p>
      <label className="fq-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search questions" aria-label="Search questions" />{query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={14} /></button>}</label>
      <div className="fq-cats" role="tablist">{faqCats.map(c => <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}><span>{c.label}</span><b>{count(c.id)}</b></button>)}</div>
      <div className="fq-help cx-dark">
        <strong>Still not sure?</strong>
        <span>Open the demo and build a report from the sample job. Nothing to install.</span>
        <button type="button" className="cx-btn ghost" onClick={() => onEnter()}>Try the live demo <ArrowRight size={15} /></button>
      </div>
    </aside>
    <div className="fq-list" data-reveal>
      {list.length === 0 && <div className="fq-empty">No question matches “{query}”. Try another word.</div>}
      {list.map(f => {
        const isOpen = open === f.q
        return <div key={f.q} className={`fq-item${isOpen ? ' open' : ''}`}>
          <button type="button" className="fq-q" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.q)}>
            <span className="fq-n">Q{String(f.n).padStart(2, '0')}</span>
            <span className="fq-t">{f.q}</span>
            <span className="fq-ic"><Plus size={16} /></span>
          </button>
          <div className="fq-a"><div><p>{f.a}</p><span className="fq-tag">{faqCats.find(c => c.id === f.cat)?.label}</span></div></div>
        </div>
      })}
    </div>
  </div>
}

// ---------- early access ----------
function EarlyAccess({ onEnter }: { onEnter: Enter }) {
  const [form, setForm] = useState({ name: '', organisation: '', email: '', password: '', state: 'QLD' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valid = form.name.trim().length > 1 && form.organisation.trim().length > 1 && /.+@.+\..+/.test(form.email) && form.password.length >= 8
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!valid) return
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg = data.code === 'email_taken' ? 'That email is already registered. Sign in instead.' : data.error ?? 'Something went wrong'
        toast.error(data.code === 'email_taken' ? 'That email is already registered' : 'Couldn’t create your account', { description: data.code === 'email_taken' ? 'Sign in instead, or use a different email.' : msg, id: 'cta-register' })
        throw new Error(msg)
      }
      const first = (data.user?.name ?? '').split(' ')[0]
      toast.flash({ tone: 'success', title: `Welcome to Colosseum${first ? `, ${first}` : ''}`, description: 'Your workspace is ready with a sample job to explore.' })
      toast.success('Account created', { description: 'Taking you to your dashboard…', id: 'cta-register' })
      window.location.assign('/dashboard')
    } catch (err) { setError((err as Error).message); setBusy(false); if ((err as Error).name === 'TypeError') toast.error('Can’t reach the server', { description: 'Check your connection and try again.', id: 'cta-register' }) }
  }
  return <div className="cx-cta-grid">
    <div className="cx-cta-copy"><h2>One report you can explain, line by line.</h2><p>Create a free account and a sample mould job is waiting inside. Take it from records to a finished report in about ten minutes. Buy credits only when you’re ready to issue.</p><div className="cx-hero-actions"><button type="button" className="cx-btn big" onClick={() => { const el = document.getElementById('cx-signup-name'); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); window.setTimeout(() => el?.focus({ preventScroll: true }), 450) }}>Create free account <ArrowRight size={16} /></button><button type="button" className="cx-btn big ghost" onClick={() => onEnter()}><Play size={15} />Try the demo first</button></div><span className="cx-preview-tag">Already have an account? <a href="/login">Sign in</a></span></div>
    <form className="cx-form" onSubmit={submit} noValidate>
      <h3>Create your free account</h3>
      <label>Your name<input id="cx-signup-name" autoComplete="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
      <div className="cx-form-row"><label>Business<input autoComplete="organization" value={form.organisation} onChange={e => setForm({ ...form, organisation: e.target.value })} /></label><label>State<select value={form.state} onChange={e => setForm({ ...form, state: e.target.value })}>{['QLD', 'NSW', 'VIC', 'WA', 'SA', 'TAS', 'ACT', 'NT'].map(s => <option key={s}>{s}</option>)}</select></label></div>
      <label>Email<input type="email" autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
      <label>Password<input type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
      {error && <p className="cx-form-error" role="alert">{error}</p>}
      <button className="cx-btn wide" disabled={!valid || busy}>{busy ? 'Creating your workspace…' : 'Create account'}</button>
      <small>Free to start. No card needed until you buy credits.</small>
    </form>
  </div>
}

// ---------- page ----------
// ---------- footer ----------
function SiteFooter({ onEnter }: { onEnter: Enter }) {
  const cols: { title: string; links: { label: string; href?: string; demo?: boolean }[] }[] = [
    { title: 'Product', links: [{ label: 'Product tour', href: '#tour' }, { label: 'What it does', href: '#validate' }, { label: 'Pricing', href: '#pricing' }, { label: 'Getting started', href: '#onboarding' }] },
    { title: 'For restorers', links: [{ label: 'Who it’s for', href: '#fit' }, { label: 'Value', href: '#value' }, { label: 'FAQ', href: '#faq' }] },
    { title: 'Account', links: [{ label: 'Create free account', href: '/register' }, { label: 'Sign in', href: '/login' }, { label: 'Try the live demo', demo: true }] },
  ]
  return <footer className="ft">
    <div className="ft-glow" aria-hidden />
    <div className="cx-wrap ft-in">
      <div className="ft-top">
        <div className="ft-brand">
          <a href="#top" className="ft-logo" aria-label="Colosseum home"><ColosseumLogo className="cx-brand-logo" /><span>Colosseum</span></a>
          <p>Evidence reports for mould and indoor-air jobs. Upload the job’s records, get one clear, source-linked report you can stand behind.</p>
          <blockquote className="ft-manifesto" cite="/">
            <p><FileCheck size={14} aria-hidden /><span><strong>Every line</strong> <em>linked to a record</em>.</span></p>
            <p><CreditCard size={14} aria-hidden /><span><strong>Priced in AUD</strong> — <em>no subscription</em>.</span></p>
            <p><ShieldCheck size={14} aria-hidden /><span><em>Your judgement</em> stays <strong>yours</strong>.</span></p>
          </blockquote>
        </div>
        {cols.map(c => <div key={c.title} className="ft-col">
          <h5>{c.title}</h5>
          <ul>{c.links.map(l => <li key={l.label}>{l.demo
            ? <button type="button" onClick={() => onEnter()}>{l.label}<ArrowUpRight size={13} /></button>
            : <a href={l.href}>{l.label}{l.href?.startsWith('/') && <ArrowUpRight size={13} />}</a>}</li>)}</ul>
        </div>)}
      </div>
      <svg className="ft-word" viewBox="0 0 1000 140" aria-hidden><defs><linearGradient id="ftg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a5b4fc" stopOpacity=".26" /><stop offset=".9" stopColor="#a5b4fc" stopOpacity="0" /></linearGradient></defs><text x="500" y="128" textAnchor="middle" textLength="996" lengthAdjust="spacingAndGlyphs" fill="url(#ftg)">COLOSSEUM</text></svg>
      <div className="ft-bottom">
        <span>© 2026 Colosseum. Made for Australian restorers.</span>
        <span className="ft-note">Evidence organisation, not professional determination.</span>
        <a href="#top" className="ft-up" aria-label="Back to top"><ArrowUp size={15} /></a>
      </div>
    </div>
  </footer>
}

export default function MarketingSite({ onEnterWorkspace }: { onEnterWorkspace: Enter }) {
  useReveal()
  const { progress, scrolled, active } = useHeaderState()
  const [menu, setMenu] = useState(false)
  const enter: Enter = view => onEnterWorkspace(view)
  const nav = useMemo(() => [['tour', 'Product tour'], ['fit', 'Who it’s for'], ['value', 'Value'], ['validate', 'What it does'], ['pricing', 'Pricing'], ['onboarding', 'Getting started'], ['faq', 'FAQ']], [])
  return <main className="cx" id="top">
    <header className={`cx-header hd${scrolled ? ' scrolled' : ''}${menu ? ' menu-open' : ''}`}>
      <div className="cx-header-in hd-bar">
        <a href="#top" className="cx-brand" aria-label="Colosseum home"><ColosseumLogo className="cx-brand-logo" /><span>Colosseum</span></a>
        <nav className={`hd-nav${menu ? ' open' : ''}`} aria-label="Main">
          <div className="hd-links">{nav.map(([id, label]) => <a key={id} href={`#${id}`} className={`${active === id ? 'on' : ''}${id === 'value' || id === 'onboarding' ? ' hd-opt' : ''}`} aria-current={active === id ? 'true' : undefined} onClick={() => setMenu(false)}>{label}</a>)}</div>
          <div className="hd-actions"><a className="hd-signin" href="/login">Sign in</a><a className="cx-btn small" href="/register">Get started <ArrowRight size={14} /></a></div>
        </nav>
        <button className="cx-menu hd-menu" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={20} /> : <Menu size={20} />}</button>
        <span className="hd-progress" style={{ transform: `scaleX(${progress})` }} />
      </div>
    </header>

    <section className="cx-hero" id="discover">
      <div className="cx-hero-copy">
        <span className="cx-eyebrow cx-rise" style={{ ['--d' as string]: 0 }}><span className="hx-new">New</span>AI-drafted evidence reports for Australian restorers</span>
        <h1 className="cx-rise" style={{ ['--d' as string]: 1 }}>Turn a job’s records into <em>one evidence report.</em></h1>
        <p className="cx-rise" style={{ ['--d' as string]: 2 }}>Leak reports, moisture readings, lab sheets, photos and emails go in. A clear, source-linked report comes out, ready for the insurer, the owner or a lawyer.</p>
        <div className="cx-hero-actions cx-rise" style={{ ['--d' as string]: 3 }}><a className="cx-btn big" href="/register">Start free <ArrowRight size={16} /></a><button className="cx-btn big ghost" onClick={() => enter()}><Play size={15} />Try the live demo</button></div>
        <ul className="hx-trust cx-rise" style={{ ['--d' as string]: 4 }}><li><Check size={14} />Free watermarked drafts</li><li><Check size={14} />{formatMoney(PRO_PACK.price)} for {PRO_PACK.credits} reports</li><li><Check size={14} />No subscription</li></ul>
      </div>
      <HeroVisual />
    </section>
    <div className="cx-strip" aria-label="What it covers"><span><Clock size={15} />Built for mould and indoor-air jobs</span><span><FileText size={15} />Reports, labs, diaries, photos, email</span><span><CheckCircle2 size={15} />Every line traceable to a record</span><span><Gavel size={15} />Ready for adjusters, owners and lawyers</span></div>

    <section className="cx-problem">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">THE PROBLEM</span><h2>The records are all there. <em>Explaining them is the hard part.</em></h2></div>
        <div className="cx-questions">{[[Gavel, 'Loss adjuster', 'Was the wall dry before you closed it up?'], [Home, 'Owner', 'Why did the counts go up during the work?'], [FileText, 'Lawyer', 'Which record says that?']].map(([Icon, who, q], i) => { const I = Icon as typeof Gavel; return <figure className="cx-q" key={who as string} data-reveal style={{ transitionDelay: `${i * 90}ms` }}><I size={18} /><blockquote>“{q as string}”</blockquote><figcaption>{who as string}</figcaption></figure> })}</div>
        <p className="cx-problem-foot" data-reveal>Today the answer sits across email threads, spreadsheets, lab PDFs and a camera roll. Pulling it together takes hours, and gaps get found late.</p>
      </div>
    </section>

    <Showcase onEnter={enter} />

    <section className="cx-section" id="tour">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">PRODUCT TOUR · 5 STEPS</span><h2>From a pile of records to a report <em>you can stand behind.</em></h2><p>Every screen below is interactive. Click through it like you would on a real job.</p></div>
        <div data-reveal><Tour onEnter={enter} /></div>
      </div>
    </section>

    <section className="cx-section alt" id="fit">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">WHAT CHANGES IN YOUR WEEK</span><h2>Same job. <em>Different week.</em></h2></div>
        <div data-reveal><BeforeAfter /></div>
        <div className="cx-head small" data-reveal><span className="cx-kicker">WHO IT’S FOR</span><h3>Built for the people who have to explain a job afterwards</h3></div>
        <div data-reveal><Audiences /></div>
        <p className="cx-standards" data-reveal><ShieldCheck size={16} />Fits around the IICRC-based workflow your team already follows. Colosseum doesn’t certify compliance with any standard.</p>
      </div>
    </section>

    <section className="cx-section" id="value">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">EVALUATE</span><h2>Work out what it’s worth <em>with your own numbers.</em></h2><p>We don’t quote time savings we can’t back up. Put in your figures and see the result.</p></div>
        <div data-reveal><ValueCalc /></div>
      </div>
    </section>

    <section className="cx-section alt" id="visualise">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">VISUALISE</span><h2>See it with <em>your name on it.</em></h2><p>Type your business and a recent job. This is the cover your client would get.</p></div>
        <div data-reveal><Visualise /></div>
      </div>
    </section>

    <section className="cx-section" id="validate">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">WHERE THE LINE SITS</span><h2>Clear about what it does. <em>And what it doesn’t.</em></h2><p>Colosseum organises evidence. It never takes the professional call away from you.</p></div>
        <div className="cx-scope" data-reveal>
          <article className="cx-scope-card does"><header><span><CheckCircle2 size={18} /></span><h3>What it does</h3></header><ul>{['A workspace for every property or incident', 'A timeline built from the records’ own dates', 'A before, during and after sampling chart', 'Findings linked to supporting and conflicting records', 'Gaps listed with the question and who holds the record', 'A print-ready report with a source register'].map(t => <li key={t}><Check size={15} />{t}</li>)}</ul></article>
          <article className="cx-scope-card doesnt"><header><span><X size={18} /></span><h3>What it won’t do</h3></header><ul>{[['Decide whether a building is clear', 'Clearance stays with the qualified assessor.'], ['Make health findings', 'No statements about occupants or exposure.'], ['Guess numbers', 'Missing readings are shown as missing.'], ['Claim compliance', 'It fits your workflow. It doesn’t certify it.']].map(([t, d]) => <li key={t}><MinusCircle size={15} /><span><b>{t}</b><small>{d}</small></span></li>)}</ul></article>
          <article className="cx-scope-card you"><header><span><Users size={18} /></span><h3>What you bring</h3></header><ul>{['The job’s records', 'Your findings and professional commentary', 'Your review of every section before export', 'Your business details for the report cover'].map(t => <li key={t}><ArrowRight size={15} />{t}</li>)}</ul><div className="cx-scope-data"><LockKeyhole size={15} /><p><b>Your data.</b> The live demo keeps everything in your browser. With an account, records sit in your private workspace and only your team can open them.</p></div></article>
        </div>
        <p className="cx-scope-line" data-reveal><ColosseumLogo className="cx-scope-logo" />It organises the evidence. <em>The judgement stays with you.</em></p>
      </div>
    </section>

    <section className="cx-section alt" id="pricing">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">PRICING</span><h2>Pay for the reports you issue. <em>Nothing else.</em></h2></div>
        <Pricing onEnter={enter} />
      </div>
    </section>

    <section className="cx-section" id="onboarding">
      <div className="cx-wrap">
        <div className="cx-head" data-reveal><span className="cx-kicker">GETTING STARTED</span><h2>Your first report <em>in your first week.</em></h2><p>Here’s what happens after you sign up, who does what, and how long each step takes.</p></div>
        <Onboarding />
      </div>
    </section>

    <section className="cx-section alt" id="faq">
      <div className="cx-wrap"><FaqSection onEnter={enter} /></div>
    </section>

    <section className="cx-section cx-final" id="start">
      <div className="cx-wrap"><EarlyAccess onEnter={enter} /></div>
    </section>

    <SiteFooter onEnter={enter} />
  </main>
}

