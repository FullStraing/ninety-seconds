import type { ReactNode } from 'react'
import type { AdviceId } from '../../report/advice.ts'

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 5, strokeLinecap: 'butt', strokeLinejoin: 'miter' } as const
const DRAWINGS: Record<AdviceId, ReactNode> = {
  low: <><path d="M6 14q8-8 16 0t16 0 16 0 8 0" {...line} /><circle cx="51" cy="35" r="6" /><path d="M44 41 22 42 12 56M40 42l6 14M22 42l8 14" {...line} strokeWidth={7} /></>,
  hot_door: <><path d="M14 58V6h26v52" {...line} /><circle cx="33" cy="33" r="3" /><path d="M48 46q-6-8 0-16t0-16M58 46q-6-8 0-16t0-16" {...line} strokeWidth={4} /></>,
  seal: <><path d="M16 46V6h32v40" {...line} /><circle cx="40" cy="27" r="3" /><path d="M6 54q6-8 13 0t13 0 13 0 13 0" {...line} strokeWidth={8} /></>,
  close: <><path d="M10 58V6h24v52z" {...line} /><circle cx="28" cy="33" r="3" /><path d="M60 32H42m8-9-9 9 9 9" {...line} /></>,
  call: <><path d="M14 8l10-2 5 14-7 5q4 10 14 15l6-7 13 6-3 11q-4 8-16 2Q12 40 10 18q0-7 4-10z" /><path d="M38 8q16 2 18 18M38 18q7 1 8 9" {...line} strokeWidth={4} /></>,
  signal: <><path d="M8 6h48v52H8zM32 6v52" {...line} /><path d="M38 44V22l14 5-14 6" {...line} strokeWidth={4} /></>,
  lift: <><path d="M10 6h44v52H10zM32 6v52" {...line} /><path d="m16 28 5-8 5 8zM38 34l5 8 5-8z" /></>,
  two_ways: <><circle cx="32" cy="12" r="6" /><path d="M32 18v18M32 36l-7 20M32 36l7 20M22 28H4m7-8-8 8 8 8M42 28h18m-7-8 8 8-8 8" {...line} /></>,
  stay_out: <><path d="M12 24h40v30H12zM24 24V12h16v12" {...line} /><path d="M12 38h40" {...line} /></>,
  no_water: <><path d="M14 16h32l-5 24H19z" {...line} /><path d="M20 46l-4 10M32 46v12M44 46l4 10" {...line} /></>,
  power: <><path d="M20 4v16M44 4v16M12 20h40v10q0 14-20 14T12 30zM32 44v16" {...line} /></>,
}

interface Props {
  readonly id: AdviceId
  readonly kind: 'do' | 'dont'
}
/** A sign like the ones on a wall: a green square says what to do, a red ring what not to do. */
export const Sign = ({ id, kind }: Props) => (
  <svg className={`sign is-${kind}`} viewBox="0 0 100 100" aria-hidden="true">
    {kind === 'do' ? <rect width="100" height="100" rx="7" className="sign-base" /> : <circle cx="50" cy="50" r="45" className="sign-ring" />}
    <g transform={kind === 'do' ? 'translate(15 15) scale(1.09)' : 'translate(23 23) scale(.84)'} className="sign-ink">{DRAWINGS[id]}</g>
    {kind === 'dont' && <path d="M18 18 82 82" className="sign-ring" />}
  </svg>
)
