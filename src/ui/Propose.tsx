import type { FormEvent, RefObject } from 'react'
import type { ThreeFutures } from '../engine/strategies.ts'
import { MAX_FUTURES } from '../server/game.ts'
import type { Refused } from '../server/game.ts'

/** The actions typed so far: one field, or up to 3 to compare. */
export const filled = (moves: readonly string[]): readonly string[] => moves.map((move) => move.trim()).filter((move) => move.length > 0)

interface Props {
  readonly moves: readonly string[]
  readonly onChange: (moves: readonly string[]) => void
  readonly onSubmit: (event: FormEvent) => void
  readonly busy: boolean
  readonly input: RefObject<HTMLInputElement | null>
  readonly three: ThreeFutures
  readonly onThree: () => void
  /** Moves to press instead of typing. */
  readonly hints: readonly string[]
  readonly onHint: (hint: string) => void
}

/** One field, more fields to see futures side by side, and the one chance to be shown three. */
export function Propose({ moves, onChange, onSubmit, busy, input, three, onThree, hints, onHint }: Props) {
  const count = filled(moves).length
  const set = (index: number, value: string) => onChange(moves.map((move, at) => (at === index ? value : move)))
  return (
    <form className="propose" onSubmit={onSubmit}>
      <div className="moves">
        {moves.map((move, index) => (
          <div className="move-row" key={index}>
            <input
              ref={index === 0 ? input : undefined} value={move} onChange={(event) => set(index, event.target.value)} maxLength={200} disabled={busy} autoComplete="off"
              placeholder={index === 0 ? 'What do you do?' : 'Or...'} aria-label={index === 0 ? 'What do you do?' : `Action ${index + 1}`}
            />
            {index > 0 && <button type="button" className="icon" onClick={() => onChange(moves.filter((_, at) => at !== index))} disabled={busy} aria-label={`Remove action ${index + 1}`}>×</button>}
            {index === moves.length - 1 && moves.length < MAX_FUTURES && <button type="button" className="icon" onClick={() => onChange([...moves, ''])} disabled={busy} aria-label="Compare with another action" title="Compare with another action">+</button>}
          </div>
        ))}
      </div>
      <button type="submit" className="primary" disabled={busy || count === 0}>SEE THE FUTURE</button>
      {three === 'ready' && <button type="button" className="three-button" onClick={onThree} disabled={busy}><span aria-hidden="true"><i /><i /><i /></span>SHOW ME THREE FUTURES</button>}
      {three !== 'ready' && hints.length > 0 && <div className="hints">{hints.map((hint) => <button type="button" key={hint} onClick={() => onHint(hint)} disabled={busy}>{hint}</button>)}</div>}
    </form>
  )
}

interface DecideProps {
  readonly seconds: number
  readonly gauge: number
  readonly gaugeLabel: string
  readonly thinkSeconds: number
  readonly busy: boolean
  readonly onDo: () => void
  readonly onChangeMind: () => void
}
/** One future on screen: live it, or pay a few seconds to think again. */
export const Decide = ({ seconds, gauge, gaugeLabel, thinkSeconds, busy, onDo, onChangeMind }: DecideProps) => (
  <div className="decide">
    <button type="button" className="primary" onClick={onDo} disabled={busy} autoFocus>DO IT <small>-{seconds}s, -{gauge}% {gaugeLabel}</small></button>
    <button type="button" className="secondary" onClick={onChangeMind} disabled={busy}>CHANGE MY MIND <small>-{thinkSeconds}s</small></button>
  </div>
)

/** Options that were not filmed, each with its own reason. */
export function NotFilmed({ refused }: { readonly refused: readonly Refused[] }) {
  if (refused.length === 0) return null
  return <ul className="not-filmed" aria-label="Not filmed">{refused.map(({ input, error }, index) => <li key={index}><q>{input}</q> {error}</li>)}</ul>
}
