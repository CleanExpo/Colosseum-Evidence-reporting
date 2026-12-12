'use client'

// The evidence report (a neutral draft, never a final report): A4 pages for screen preview and print / Save as PDF.
// Layout follows the shape of restoration and indoor-air reports used in Australia:
// cover, document control, executive summary, scope and method, site details,
// records, chronology, results, findings, gaps and next steps, limitations, sign-off, appendices.

import type { ReactNode } from 'react'
import { ColosseumLogo } from '@/components/brand'
import { samplingPhases, samplingSeries, type Finding, type Job, type Profile, type RecordItem } from '@/lib/demo-data'
import { refId, GAPS_SECTION_TITLE, type ReportDraft } from '@/lib/report-draft'
import { NEUTRAL_REPORT_LINE } from '@/lib/copy'

export type DocEvent = { record: RecordItem; date: string; time: string; title: string; text: string; tag: string; undated: boolean }

type Props = {
  job: Job
  profile: Profile
  records: RecordItem[]
  findings: Finding[]
  events: DocEvent[]
  draft: ReportDraft
  scope: string
  limitations: string
  notes: string
  mode: 'preview' | 'free' | 'professional'
  branded: boolean
  allReviewed: boolean
  hasSampling: boolean
}

const today = () => new Date().toLocaleDateString('en-AU', { day: '2-digit', month: 'long', year: 'numeric' })
const paras = (text: string) => text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
const statusTone = (s: string) => s === 'Verified against source' ? 'ok' : s === 'Conflicting evidence' ? 'bad' : s === 'Needs clarification' ? 'warn' : 'info'

function Refs({ refs }: { refs: string[] }) {
  if (!refs.length) return null
  return <span className="rd-refs">{refs.map(r => <span key={r} className="rd-ref">{refId(r)}</span>)}</span>
}

function SamplingBars() {
  const W = 560, H = 190, base = 160, top = 18
  const max = Math.max(...samplingSeries.flatMap(s => [...s.values]))
  const groupW = (W - 60) / samplingPhases.length
  const barW = 26
  const tones = ['#4f46e5', '#06b6d4', '#94a3b8']
  return <svg viewBox={`0 0 ${W} ${H}`} className="rd-chart" role="img" aria-label="Raw counts by sampling location, before, during and after work">
    {[0, .25, .5, .75, 1].map(t => { const y = base - t * (base - top); return <g key={t}><line x1="44" x2={W - 8} y1={y} y2={y} className="rd-grid" /><text x="38" y={y + 3} textAnchor="end" className="rd-axis">{Math.round(max * t)}</text></g> })}
    {samplingPhases.map((p, pi) => { const gx = 60 + pi * groupW + (groupW - samplingSeries.length * (barW + 6)) / 2; return <g key={p.key}>
      {samplingSeries.map((s, si) => { const v = s.values[pi]; const h = (v / max) * (base - top); const x = gx + si * (barW + 6); return <g key={s.key}><rect x={x} y={base - h} width={barW} height={h} rx="3" fill={tones[si]} /><text x={x + barW / 2} y={base - h - 4} textAnchor="middle" className="rd-val">{v}</text></g> })}
      <text x={60 + pi * groupW + groupW / 2} y={base + 16} textAnchor="middle" className="rd-label">{p.label}</text>
      <text x={60 + pi * groupW + groupW / 2} y={base + 28} textAnchor="middle" className="rd-axis">{p.date} · {p.record}</text>
    </g> })}
  </svg>
}

export function ReportDocument(p: Props) {
  const { job, profile, records, findings, events, draft, scope, limitations, notes, mode, branded, allReviewed, hasSampling } = p
  const issued = mode === 'professional'
  const reportNo = `${job.id}-ER01`
  const revision = issued ? '0' : 'A'
  const org = branded ? profile.organization : 'Colosseum'
  const verified = findings.filter(f => f.status === 'Verified against source').length
  const conflicts = findings.reduce((c, f) => c + f.conflict.length, 0)
  const gaps = findings.filter(f => f.gap.trim())
  const datedEvents = events.filter(e => !e.undated).slice().reverse()
  const undated = events.filter(e => e.undated)
  const photos = records.filter(r => r.fileUrl && r.mime?.startsWith('image/'))

  const sections: [string, string][] = [
    ['1', 'Executive summary'], ['2', 'Scope and method'], ['3', 'Site and job details'], ['4', 'Records reviewed'], ['5', 'Chronology of events'],
    ...(hasSampling ? [['6', 'Sampling results'] as [string, string]] : []),
  ]
  const n = (k: number) => String(hasSampling ? k : k > 6 ? k - 1 : k)
  sections.push([n(7), 'Findings'], [n(8), 'Information gaps and next steps'], [n(9), 'Limitations'], [n(10), 'Reviewer commentary'], [n(11), 'Declaration'], ['A', 'Appendix A · Source register'])
  if (photos.length) sections.push(['B', 'Appendix B · Photographs'])

  const head = <div className="rd-run-head"><span>{org} · Evidence review report</span><span>{reportNo} · Rev {revision}</span></div>
  const foot = <div className="rd-run-foot"><span>{job.name} · {job.address}</span><span>{issued ? 'Confidential' : 'Draft for review'}</span><span className="rd-neutral">{NEUTRAL_REPORT_LINE}</span></div>
  const Page = ({ children, className = '', brk = false }: { children: ReactNode; className?: string; brk?: boolean }) => <section className={`rd-page ${brk ? 'rd-break' : ''} ${className}`}>{head}<div className="rd-body">{children}</div>{foot}{mode === 'free' && <div className="rd-wm" aria-hidden>DRAFT · COLOSSEUM FREE</div>}</section>
  const H = ({ no, children }: { no: string; children: ReactNode }) => <h2 className="rd-h2"><span>{no}</span>{children}</h2>

  return <div className={`rd-doc rd-${mode}`}>
    {mode === 'free' && <div className="rd-wm rd-wm-print" aria-hidden>DRAFT · COLOSSEUM FREE</div>}
    {/* ---------- cover ---------- */}
    <section className="rd-page rd-cover">
      <div className="rd-cover-band">
        <div className="rd-cover-brand">{branded ? <><span className="rd-org-mark">{profile.organization[0]}</span><span>{profile.organization}</span></> : <><ColosseumLogo className="rd-logo" mono /><span>Colosseum</span></>}</div>
        <span className={`rd-issue ${issued ? 'ok' : ''}`}>{issued ? 'Reviewed · Version 0' : 'Draft · Version A'}</span>
        <div className="rd-cover-title">
          <small>WATER DAMAGE · MOULD · INDOOR AIR</small>
          <h1>Evidence review report</h1>
          <p>{job.name}</p>
          <span>{job.address}</span>
        </div>
        <svg className="rd-cover-art" viewBox="0 0 400 200" aria-hidden><defs><linearGradient id="rdg" x1="0" x2="1"><stop offset="0" stopColor="#22d3ee" /><stop offset=".5" stopColor="#818cf8" /><stop offset="1" stopColor="#c084fc" /></linearGradient></defs>{[0, 1, 2, 3, 4].map(i => <path key={i} d={`M0 ${150 - i * 18} C 90 ${110 - i * 22}, 160 ${190 - i * 14}, 260 ${120 - i * 20} S 380 ${90 - i * 10}, 400 ${100 - i * 16}`} stroke="url(#rdg)" strokeWidth="1.4" fill="none" opacity={0.9 - i * 0.15} />)}</svg>
      </div>
      <div className="rd-cover-body">
        <dl className="rd-cover-facts">
          <div><dt>Report number</dt><dd>{reportNo}</dd></div>
          <div><dt>Date prepared</dt><dd>{today()}</dd></div>
          <div><dt>Prepared for</dt><dd>{job.client}</dd></div>
          <div><dt>Incident date</dt><dd>{job.incidentDate}</dd></div>
          <div><dt>Prepared by</dt><dd>{profile.name}<small>{profile.role}, {profile.organization}</small></dd></div>
          <div><dt>Job reference</dt><dd>{job.id}</dd></div>
        </dl>
        <div className="rd-cover-stats">
          <div><b>{records.length}</b><span>records reviewed</span></div>
          <div><b>{datedEvents.length}</b><span>dated events</span></div>
          <div><b>{findings.length}</b><span>findings · {verified} verified</span></div>
          <div><b>{gaps.length}</b><span>open information gaps</span></div>
        </div>
        <p className="rd-cover-note"><strong>{NEUTRAL_REPORT_LINE}</strong> This report organises the records listed in Appendix A. It does not make a clearance, safety or health determination. Interpretation and conclusions rest with the qualified reviewer named above.</p>
      </div>
      <div className="rd-cover-foot"><span>Confidential · prepared for {job.client}</span><span>{org}</span></div>
      {mode === 'free' && <div className="rd-wm" aria-hidden>DRAFT · COLOSSEUM FREE</div>}
    </section>

    {/* ---------- document control + contents ---------- */}
    <Page brk>
      <h2 className="rd-h2 plain">Document control</h2>
      <table className="rd-table">
        <thead><tr><th>Version</th><th>Date</th><th>Description</th><th>Prepared by</th><th>Reviewed</th></tr></thead>
        <tbody>
          <tr><td>A</td><td>{today()}</td><td>Draft for professional review</td><td>{profile.name}</td><td>{allReviewed ? 'All sections' : 'In progress'}</td></tr>
          {issued && <tr><td>0</td><td>{today()}</td><td>Reviewed version recorded</td><td>{profile.name}</td><td>All sections</td></tr>}
        </tbody>
      </table>
      <table className="rd-table compact">
        <thead><tr><th>Distribution</th><th>Organisation</th><th>Format</th></tr></thead>
        <tbody><tr><td>Client</td><td>{job.client}</td><td>PDF</td></tr><tr><td>File copy</td><td>{profile.organization}</td><td>PDF</td></tr></tbody>
      </table>
      <h2 className="rd-h2 plain">Contents</h2>
      <ol className="rd-toc">{sections.map(([no, name]) => <li key={no}><span>{no}</span><b>{name}</b><i /></li>)}</ol>
      <div className="rd-glance">
        <div><span>Records</span><b>{records.length}</b></div>
        <div><span>Findings verified</span><b>{verified}<small>/{findings.length}</small></b></div>
        <div><span>Conflicting references</span><b>{conflicts}</b></div>
        <div><span>Open gaps</span><b>{gaps.length}</b></div>
        <div><span>Undated records</span><b>{undated.length}</b></div>
      </div>
    </Page>

    {/* ---------- 1–3 ---------- */}
    <Page brk>
      <H no="1">Executive summary</H>
      {paras(draft.executiveSummary).map((t, i) => <p key={i} className="rd-p">{t}</p>)}
      {draft.keyObservations.length > 0 && <div className="rd-callout"><h3>Key observations</h3><ul>{draft.keyObservations.map((o, i) => <li key={i}><span>{o.text}</span><Refs refs={o.refs} /></li>)}</ul></div>}
      {draft.source === 'ai' && <p className="rd-fine">Narrative drafted with AI assistance from the records in Appendix A only, then reviewed and edited by {profile.name}. Every observation cites its source record.</p>}

      <H no="2">Scope and method</H>
      <h3 className="rd-h3">2.1 Scope</h3>
      {paras(scope).map((t, i) => <p key={i} className="rd-p">{t}</p>)}
      <h3 className="rd-h3">2.2 Method</h3>
      <ol className="rd-steps">
        <li><b>Records received.</b> Each record was logged with a reference number, type and the date stated on the record itself.</li>
        <li><b>Chronology.</b> Events were placed in order using the dates inside the records. Records without a date were not placed.</li>
        <li><b>Findings.</b> Each finding was checked against the records that support it and the records that cut against it.</li>
        <li><b>Gaps.</b> Missing records were listed with the question that would close each one and who is likely to hold it.</li>
      </ol>

      <H no="3">Site and job details</H>
      <table className="rd-table kv"><tbody>
        <tr><th>Property</th><td>{job.name}</td></tr>
        <tr><th>Address</th><td>{job.address}</td></tr>
        <tr><th>Client</th><td>{job.client}</td></tr>
        <tr><th>Incident date</th><td>{job.incidentDate}</td></tr>
        <tr><th>Job description</th><td>{job.description || 'Not entered'}</td></tr>
        <tr><th>Assigned to</th><td>{job.assigned}</td></tr>
      </tbody></table>
    </Page>

    {/* ---------- 4–5 ---------- */}
    <Page>
      <H no="4">Records reviewed</H>
      <p className="rd-p">{records.length} records were received for this job. The full register with file details is in Appendix A.</p>
      <table className="rd-table">
        <thead><tr><th>Ref</th><th>Record</th><th>Type</th><th>Date on record</th><th>Review</th></tr></thead>
        <tbody>{records.map(r => <tr key={r.id}><td className="rd-mono">{r.id}</td><td>{r.name}</td><td>{r.type}</td><td>{r.date}</td><td><span className={`rd-chip ${r.status === 'Reviewed' ? 'ok' : 'warn'}`}>{r.status}</span></td></tr>)}</tbody>
      </table>

      <H no="5">Chronology of events</H>
      <p className="rd-p">Dates and times are taken from the records. Nothing has been inferred.</p>
      <table className="rd-table chrono">
        <thead><tr><th>Date</th><th>Event</th><th>Source</th></tr></thead>
        <tbody>{datedEvents.map(e => <tr key={e.record.id}><td className="rd-nowrap">{e.date.replace(/\b([A-Z])([A-Z]+)\b/g, (_, a, b) => a + b.toLowerCase())}<small>{e.time}</small></td><td><b>{e.title}</b><span>{e.text}</span></td><td className="rd-mono">{e.record.id}</td></tr>)}</tbody>
      </table>
      {undated.length > 0 && <p className="rd-fine">Not placed on the chronology because the record has no date: {undated.map(e => e.record.id).join(', ')}.</p>}
    </Page>

    {/* ---------- 6–7 ---------- */}
    <Page>
      {hasSampling && <>
        <H no="6">Sampling results</H>
        <p className="rd-p">Raw counted structures as written on the laboratory worksheets. No thresholds, conversions or comparisons have been applied.</p>
        <table className="rd-table num">
          <thead><tr><th>Location</th>{samplingPhases.map(ph => <th key={ph.key}>{ph.label}<small>{ph.date} · {ph.record}</small></th>)}</tr></thead>
          <tbody>{samplingSeries.map(s => <tr key={s.key}><td>{s.label.replace(' · ', ', ')}</td>{s.values.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
        </table>
        <figure className="rd-figure"><SamplingBars /><figcaption>Figure 1 · Raw counts by location and sampling round. Source: {samplingPhases.map(ph => ph.record).join(', ')}.</figcaption></figure>
      </>}
      <H no={n(7)}>Findings</H>
      {findings.length === 0 && <p className="rd-p">No findings have been recorded.</p>}
      {findings.map((f, i) => <article key={f.id} className="rd-finding">
        <header><span className="rd-mono">{n(7)}.{i + 1}</span><h3>{f.title}</h3><span className={`rd-chip ${statusTone(f.status)}`}>{f.status}</span></header>
        <p>{f.body}</p>
        <div className="rd-evidence">
          <div><h4>Supporting records</h4>{f.support.length ? <ul>{f.support.map(r => <li key={r}>{r}</li>)}</ul> : <p>None linked.</p>}</div>
          <div className={f.conflict.length ? 'against' : ''}><h4>Records that cut against it</h4>{f.conflict.length ? <ul>{f.conflict.map(r => <li key={r}>{r}</li>)}</ul> : <p>None linked.</p>}</div>
        </div>
      </article>)}
    </Page>

    {/* ---------- 8–11 ---------- */}
    <Page>
      <H no={n(8)}>{GAPS_SECTION_TITLE}</H>
      <p className="rd-p">Each item is a record or confirmation that is not in the material received. Questions are neutral and do not presume an answer.</p>
      <table className="rd-table gaps">
        <thead><tr><th>#</th><th>Action or question</th><th>Likely record holder</th><th>Priority</th><th>Refs</th></tr></thead>
        <tbody>{draft.nextSteps.map((s, i) => <tr key={i}><td>{i + 1}</td><td>{s.action}</td><td>{s.holder}</td><td><span className={`rd-chip ${s.priority === 'High' ? 'bad' : s.priority === 'Medium' ? 'warn' : 'info'}`}>{s.priority}</span></td><td className="rd-mono">{s.refs.join(', ') || '—'}</td></tr>)}
          {draft.nextSteps.length === 0 && <tr><td colSpan={5}>No open information gaps.</td></tr>}</tbody>
      </table>

      <H no={n(9)}>Limitations</H>
      {paras(limitations).map((t, i) => <p key={i} className="rd-p">{t}</p>)}

      <H no={n(10)}>Reviewer commentary</H>
      {notes.trim() ? paras(notes).map((t, i) => <p key={i} className="rd-p">{t}</p>) : <p className="rd-p rd-muted">No additional commentary has been added by the reviewer.</p>}
      <p className="rd-fine">Commentary is the reviewer’s own opinion and is kept apart from the source records.</p>

      <H no={n(11)}>Declaration</H>
      <p className="rd-p">The reviewer named below has read the records listed in Appendix A and each section of this draft. The observations above are drawn from those records. Where a record is missing or unclear, that is stated.</p>
      <div className="rd-sign">
        <div><span>Prepared by</span><b>{profile.name}</b><small>{profile.role}, {profile.organization}</small><i>Signature</i><i>Date</i></div>
        <div><span>Reviewed by</span><b>&nbsp;</b><small>&nbsp;</small><i>Signature</i><i>Date</i></div>
      </div>
    </Page>

    {/* ---------- appendices ---------- */}
    <Page brk>
      <H no="A">Appendix A · Source register</H>
      <table className="rd-table">
        <thead><tr><th>Ref</th><th>File</th><th>Type</th><th>Date on record</th><th>Size</th><th>Status</th></tr></thead>
        <tbody>{records.map(r => <tr key={r.id}><td className="rd-mono">{r.id}</td><td>{r.name}</td><td>{r.type}</td><td>{r.date}</td><td>{r.size}</td><td>{r.status}</td></tr>)}</tbody>
      </table>
      {photos.length > 0 && <>
        <H no="B">Appendix B · Photographs</H>
        <div className="rd-photos">{photos.map((r, i) => <figure key={r.id}><img src={r.fileUrl} alt={r.name} /><figcaption><b>Photo {i + 1}</b> · {r.name} · {r.id} · {r.date}</figcaption></figure>)}</div>
      </>}
      <p className="rd-end">End of report</p>
    </Page>
  </div>
}
