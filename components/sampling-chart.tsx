'use client'

import { useState } from 'react'
import { ArrowUpRight, FileText } from 'lucide-react'
import { samplingPhases, samplingSeries, type RecordItem } from '@/lib/demo-data'

export function SamplingChart({ records, onOpenRecord, compact = false }: { records: RecordItem[]; onOpenRecord: (r: RecordItem) => void; compact?: boolean }) {
  const [hidden, setHidden] = useState<string[]>([])
  const [point, setPoint] = useState<{ s: number; p: number }>({ s: 0, p: 1 })
  const W = 640, H = 270, top = 34, bottom = 222
  const xs = [96, 330, 566]
  const y = (v: number) => bottom - (v / 100) * (bottom - top)
  const series = samplingSeries[point.s]
  const phase = samplingPhases[point.p]
  const record = records.find(r => r.id === phase.record)
  return <div className={`sampling-card ${compact ? 'compact' : ''}`}>
    <div className="sampling-head"><div><strong>Fictional mould sampling · before, during and after work</strong><span>Raw counted structures from three fictional worksheets. Select a point to see its source.</span></div>
      <div className="sampling-legend">{samplingSeries.map(s => <button key={s.key} className={`legend-${s.tone} ${hidden.includes(s.key) ? 'off' : ''}`} aria-pressed={!hidden.includes(s.key)} onClick={() => setHidden(h => h.includes(s.key) ? h.filter(k => k !== s.key) : [...h, s.key])}><i />{s.label}</button>)}</div></div>
    <svg viewBox={`0 0 ${W} ${H}`} className="sampling-svg" role="img" aria-label="Line chart of fictional raw counts before, during and after remediation work">
      <rect x="40" y={top} width="168" height={bottom - top} className="band-before" />
      <rect x="208" y={top} width="246" height={bottom - top} className="band-during" />
      <rect x="454" y={top} width="176" height={bottom - top} className="band-after" />
      <text x="124" y={top + 14} className="band-label" textAnchor="middle">BEFORE WORK</text>
      <text x="331" y={top + 14} className="band-label" textAnchor="middle">DURING WORK</text>
      <text x="542" y={top + 14} className="band-label" textAnchor="middle">AFTER</text>
      <line x1="208" x2="208" y1={top - 14} y2={bottom} className="marker-line" /><text x="208" y={top - 18} className="marker-label" textAnchor="middle">Remediation started · 12 Nov 08:00</text>
      <line x1="454" x2="454" y1={top - 14} y2={bottom} className="marker-line" /><text x="470" y={top - 18} className="marker-label" textAnchor="middle">Work recorded complete · 14 Nov</text>
      {[0, 25, 50, 75, 100].map(v => <g key={v}><line x1="40" x2="630" y1={y(v)} y2={y(v)} className="grid-line" /><text x="32" y={y(v) + 3} className="axis-label" textAnchor="end">{v}</text></g>)}
      {samplingSeries.map((s, si) => hidden.includes(s.key) ? null : <g key={s.key} className={`series series-${s.tone}`}>
        <polyline points={s.values.map((v, i) => `${xs[i]},${y(v)}`).join(' ')} />
        {s.values.map((v, pi) => <g key={pi} className={`pt ${point.s === si && point.p === pi ? 'is-active' : ''}`} role="button" tabIndex={0} aria-label={`${s.label}, ${samplingPhases[pi].label}: ${v}`} onClick={() => setPoint({ s: si, p: pi })} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setPoint({ s: si, p: pi }) }}><circle cx={xs[pi]} cy={y(v)} r="11" className="hit" /><circle cx={xs[pi]} cy={y(v)} r="4.5" /><text x={xs[pi] + 9} y={y(v) - 8}>{v}</text></g>)}
      </g>)}
      {samplingPhases.map((p, i) => <g key={p.key}><text x={xs[i]} y={bottom + 18} className="axis-x" textAnchor="middle">{p.label}</text><text x={xs[i]} y={bottom + 31} className="axis-sub" textAnchor="middle">{p.date}</text></g>)}
    </svg>
    <div className="sampling-detail" aria-live="polite"><div><small>{phase.label.toUpperCase()} · {series.label}</small><strong>{series.values[point.p]} raw counted structures</strong><span>Recorded on {phase.date}. Invented counts. Not a concentration estimate or a safety threshold, and the change is not attributed to any cause.</span></div>{record && <button className="report-source-link" onClick={() => onOpenRecord(record)}><FileText size={13} />{record.id} · {record.name}<ArrowUpRight size={13} /></button>}</div>
  </div>
}

