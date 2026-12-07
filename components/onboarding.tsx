'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ClipboardCheck, FileCheck, FileText, FolderOpen, Layers3, ShieldCheck, Sparkles, Upload, X } from 'lucide-react'
import { ColosseumLogo } from '@/components/brand'
import { PRO_PACK, formatMoney, type Profile } from '@/lib/demo-data'

export const AU_STATES = ['QLD', 'NSW', 'VIC', 'WA', 'SA', 'TAS', 'ACT', 'NT']
export const WORK_TYPES = ['Water damage', 'Mould remediation', 'Indoor-air assessment', 'Fire & smoke', 'Insurance building claims', 'Strata & property management']

type Props = { profile: Profile; workTypes: string[]; onFinish: (p: Profile, workTypes: string[], start: 'sample' | 'new') => void; onSkip: () => void }

export function OnboardingFlow({ profile, workTypes, onFinish, onSkip }: Props) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<Profile>({ ...profile, state: profile.state ?? 'QLD' })
  const [types, setTypes] = useState<string[]>(workTypes)
  const [start, setStart] = useState<'sample' | 'new'>('sample')
  const steps = ['Welcome', 'Your business', 'Your reports', 'First job']
  const canNext = step !== 1 || (draft.organization.trim() && draft.name.trim())
  const toggleType = (t: string) => setTypes(cur => cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t])
  return <div className="modal-backdrop onboarding-backdrop" role="presentation">
    <section className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onb-title">
      <aside className="onboarding-rail">
        <div className="onboarding-brand"><ColosseumLogo className="onb-logo" /><span>Colosseum</span></div>
        <ol>{steps.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}><span>{i < step ? <Check size={12} /> : i + 1}</span>{s}</li>)}</ol>
        <p className="onboarding-time">About 3 minutes. You can change all of this later in Settings.</p>
      </aside>
      <div className="onboarding-body">
        <button className="onboarding-skip" onClick={onSkip}>Skip setup <X size={13} /></button>
        <div className="onboarding-stage" key={step}>
          {step === 0 && <>
            <span className="eyebrow">WELCOME</span>
            <h2 id="onb-title">Let’s set up your evidence workspace</h2>
            <p className="onb-lead">Colosseum turns a job’s records into one evidence report you can explain, line by line. Here’s how a job moves through it.</p>
            <div className="onb-flow">{[[Upload, 'Add the job’s records', 'Leak report, moisture readings, lab results, drying logs, photos'], [Layers3, 'See before, during and after', 'Every record on one timeline, by its own date'], [ShieldCheck, 'Check findings against records', 'What supports it, what cuts against it'], [ClipboardCheck, 'See what’s missing', 'Each gap with the question and who holds the answer'], [FileCheck, 'Review, then export', 'Nothing goes out until you’ve checked it']].map(([Icon, t, d], i) => { const I = Icon as typeof Upload; return <div className="onb-flow-step" key={t as string} style={{ animationDelay: `${i * 70}ms` }}><span><I size={16} /></span><div><strong>{t as string}</strong><small>{d as string}</small></div></div> })}</div>
          </>}
          {step === 1 && <>
            <span className="eyebrow">STEP 2 OF 4</span>
            <h2 id="onb-title">Tell us about your business</h2>
            <p className="onb-lead">This goes on your report covers.</p>
            <div className="onb-grid">
              <label>Business name<input autoFocus value={draft.organization} onChange={e => setDraft({ ...draft, organization: e.target.value })} placeholder="e.g. Southern Cross Restoration" /></label>
              <label>State<select value={draft.state} onChange={e => setDraft({ ...draft, state: e.target.value })}>{AU_STATES.map(s => <option key={s}>{s}</option>)}</select></label>
              <label>Your name<input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
              <label>Your role<input value={draft.role} onChange={e => setDraft({ ...draft, role: e.target.value })} placeholder="e.g. Restoration technician" /></label>
            </div>
            <div className="onb-label">What kind of jobs do you handle?</div>
            <div className="onb-chips">{WORK_TYPES.map(t => <button key={t} className={types.includes(t) ? 'on' : ''} aria-pressed={types.includes(t)} onClick={() => toggleType(t)}>{types.includes(t) && <Check size={12} />}{t}</button>)}</div>
          </>}
          {step === 2 && <>
            <span className="eyebrow">STEP 3 OF 4</span>
            <h2 id="onb-title">How your reports will look</h2>
            <p className="onb-lead">Free drafts carry a Colosseum watermark. Report credits remove it: {formatMoney(PRO_PACK.price)} buys {PRO_PACK.credits} reports.</p>
            <div className="onb-report">
              <div className="onb-sheet"><div className="onb-sheet-top"><span>{(draft.organization || 'Your business').toUpperCase()}</span><small>{draft.state} · EVIDENCE REPORT</small></div><div className="onb-sheet-rule" /><small className="onb-sheet-kicker">RIVERSIDE APARTMENTS · CL-2025-041</small><strong>Evidence review report</strong><p>Prepared by {draft.name || 'you'}{draft.role ? `, ${draft.role}` : ''}</p><div className="onb-lines"><i /><i /><i /><i /></div><div className="onb-watermark">Generated with Colosseum · Free report</div></div>
              <ul className="onb-points"><li><CheckCircle2 size={15} />Every finding links back to its source record</li><li><CheckCircle2 size={15} />Gaps are listed with the question that would fill them</li><li><CheckCircle2 size={15} />Your professional commentary stays separate from the evidence</li><li><Sparkles size={15} />Want your own letterhead? Add the branding add-on in Billing.</li></ul>
            </div>
          </>}
          {step === 3 && <>
            <span className="eyebrow">STEP 4 OF 4</span>
            <h2 id="onb-title">Where do you want to start?</h2>
            <p className="onb-lead">Most people look around the sample job first. It’s a fictional mould job with every feature filled in.</p>
            <div className="onb-choices">
              <button className={start === 'sample' ? 'on' : ''} onClick={() => setStart('sample')}><FolderOpen size={20} /><strong>Explore the sample job</strong><span>Riverside Apartments: leak, moisture readings, before/during/after sampling and open gaps.</span><em>Recommended</em></button>
              <button className={start === 'new' ? 'on' : ''} onClick={() => setStart('new')}><FileText size={20} /><strong>Start my first job</strong><span>Create a job and upload your own records. Files stay in your browser in this demo.</span></button>
            </div>
          </>}
        </div>
        <div className="onboarding-actions">
          {step > 0 ? <button className="button-secondary" onClick={() => setStep(step - 1)}><ArrowLeft size={14} />Back</button> : <span />}
          <div className="onb-dots">{steps.map((s, i) => <i key={s} className={i === step ? 'on' : ''} />)}</div>
          {step < steps.length - 1 ? <button className="button-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Continue<ArrowRight size={14} /></button> : <button className="button-primary" onClick={() => onFinish(draft, types, start)}>Open my workspace<ArrowRight size={14} /></button>}
        </div>
      </div>
    </section>
  </div>
}

export type ChecklistItem = { label: string; detail: string; done: boolean; view: string }

export function GettingStarted({ items, onGo, onHide }: { items: ChecklistItem[]; onGo: (view: string) => void; onHide: () => void }) {
  const done = items.filter(i => i.done).length
  const next = items.find(i => !i.done)
  return <section className="panel getting-started" aria-label="Getting started">
    <div className="gs-head"><div><span className="eyebrow">GETTING STARTED</span><h2>Your first report, step by step</h2><p>{done === items.length ? 'All done. You’ve taken a job from records to a finished report.' : `${done} of ${items.length} done${next ? `. Next: ${next.label.toLowerCase()}.` : ''}`}</p></div><div className="gs-ring" style={{ ['--p' as string]: `${done / items.length * 360}deg` }}><span>{Math.round(done / items.length * 100)}%</span></div><button className="icon-button" aria-label="Hide getting started" onClick={onHide}><X size={16} /></button></div>
    <ol className="gs-list">{items.map(item => <li key={item.label} className={item.done ? 'done' : item === next ? 'next' : ''}><span className="gs-check">{item.done ? <Check size={12} /> : null}</span><div><strong>{item.label}</strong><small>{item.detail}</small></div>{!item.done && <button className="text-link" onClick={() => onGo(item.view)}>{item === next ? 'Start' : 'Open'} <ArrowRight size={13} /></button>}</li>)}</ol>
  </section>
}
