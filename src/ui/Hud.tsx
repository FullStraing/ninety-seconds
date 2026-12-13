import type { CSSProperties } from 'react'
import { Timeline } from './Timeline.tsx'
import type { Mark } from './Timeline.tsx'

export const LOW_GAUGE = 30

interface Props {
  readonly time: number
  readonly maxTime: number
  readonly gauge: { readonly label: string; readonly value: number }
  /** What would be left after the one future on screen. */
  readonly next: { readonly time: number; readonly gauge: number } | null
  readonly place: string
  /** What the player has achieved so far, such as DOOR SEALED. */
  readonly tags?: readonly string[]
  readonly marks: readonly Mark[]
  readonly turn: number
  readonly maxTurns: number
}

export function Hud({ time, maxTime, gauge, next, place, tags = [], marks, turn, maxTurns }: Props) {
  const isLow = gauge.value < LOW_GAUGE
  return (
    <header className="hud">
      <p className="clock" aria-label={`${time} seconds left`}>{time}</p>
      <Timeline left={time} max={maxTime} next={next?.time ?? null} marks={marks} />
      <div className={`gauge ${isLow ? 'is-low' : ''}`}>
        <span>{gauge.label}</span><strong>{gauge.value}%</strong>
        <div className="bar" role="meter" aria-label={gauge.label} aria-valuenow={gauge.value} aria-valuemin={0} aria-valuemax={100} style={{ '--now': gauge.value / 100, '--next': (next?.gauge ?? gauge.value) / 100 } as CSSProperties}><i /><b /></div>
      </div>
      <div className="where">
        <strong>{place}</strong>
        <span className="pips" role="img" aria-label={`Decision ${Math.min(turn + 1, maxTurns)} of ${maxTurns}`}>{Array.from({ length: maxTurns }, (_, index) => <i key={index} className={index < turn ? 'is-used' : ''} />)}</span>
      </div>
      {tags.length > 0 && <ul className="tags">{tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>}
    </header>
  )
}
