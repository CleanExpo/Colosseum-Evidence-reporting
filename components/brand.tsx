import { useId } from 'react'

// Colosseum building mark, drawn to match the client's video branding.
export function ColosseumLogo({ className = '', title, mono = false }: { className?: string; title?: string; mono?: boolean }) {
  const id = useId().replace(/:/g, '')
  const arches = (y: number, h: number, xs: number[], w: number) => xs.map(x => <path key={`${y}-${x}`} d={`M${x} ${y + h}v-${h - w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}z`} fill="#000" />)
  return <svg className={className} viewBox="0 0 64 40" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
    <defs>
      <linearGradient id={`g${id}`} x1="0" y1="0" x2="64" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#06b6d4" /><stop offset=".5" stopColor="#6366f1" /><stop offset="1" stopColor="#a855f7" /></linearGradient>
      <mask id={`m${id}`}>
        <path d="M2 38V12.5C10 6 22 3.5 33 4c5 .2 9 1 12 2.2V18l5-3.6 6 1.2 2-2.2 4 2.6V38z" fill="#fff" />
        <rect x="2" y="15.2" width="60" height="1.6" fill="#000" />
        <rect x="2" y="26" width="60" height="1.6" fill="#000" />
        {arches(17.8, 7.4, [5, 12, 19, 26, 33, 40], 4.6)}
        {arches(29, 9, [5, 12, 19, 26, 33, 40, 47, 54], 4.8)}
        {arches(7.4, 6.4, [9, 16, 23, 30, 37], 3.8)}
      </mask>
    </defs>
    <rect width="64" height="40" fill={mono ? 'currentColor' : `url(#g${id})`} mask={`url(#m${id})`} />
  </svg>
}

export function Wordmark({ sub, className = '' }: { sub?: string; className?: string }) {
  return <span className={`wordmark ${className}`}>
    <ColosseumLogo className="wordmark-logo" />
    <span className="wordmark-text">Colosseum{sub && <small>{sub}</small>}</span>
  </span>
}
