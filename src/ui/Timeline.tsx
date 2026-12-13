import type { CSSProperties } from 'react'

/** A decision on the clock. lost: a future the player saw and did not live. */
export interface Mark {
  readonly key: string
  /** Seconds left when it was decided. */
  readonly at: number
  readonly kind: 'good' | 'bad' | 'lost'
  readonly text: string
}
interface Props {
  readonly left: number
  readonly max: number
  /** Seconds that would be left after the future on screen. */
  readonly next: number | null
  readonly marks: readonly Mark[]
}

const share = (value: number, max: number): number => Math.max(0, Math.min(1, value / max))

/** The clock as a line. Decisions are points on it, and futures that never happened branch off and end. */
export function Timeline({ left, max, next, marks }: Props) {
  const forks = new Map<number, number>()
  const placed = marks.map((mark) => {
    const order = mark.kind === 'lost' ? forks.get(mark.at) ?? 0 : 0
    if (mark.kind === 'lost') forks.set(mark.at, order + 1)
    return { ...mark, order }
  })
  return (
    <div className="timeline">
      <div className="track" role="meter" aria-label="Time left" aria-valuenow={left} aria-valuemin={0} aria-valuemax={max}>
        <i className="spent" style={{ '--to': 1 - share(left, max) } as CSSProperties} />
        {next !== null && <i className="cost-ahead" style={{ '--from': 1 - share(left, max), '--to': 1 - share(next, max) } as CSSProperties} />}
      </div>
      <ol>
        {placed.map(({ key, at, kind, text, order }) => (
          <li key={key} className={`is-${kind}`} style={{ '--at': 1 - share(at, max), '--order': order } as CSSProperties} tabIndex={0}>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
