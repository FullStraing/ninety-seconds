import type { FormEvent, ReactNode, RefObject } from 'react'
import { MAX_FUTURES } from '../server/game.ts'
import type { Refused } from '../server/game.ts'

/** The actions typed so far: one field, or up to 3 to compare. */
export const filled = (moves: readonly string[]): readonly string[] => moves.map((move) => move.trim()).filter((move) => move.length > 0)

interface ProposeProps {
  readonly label: string
  readonly moves: readonly string[]
  readonly onChange: (moves: readonly string[]) => void
  readonly onSubmit: (event: FormEvent) => void
  readonly busy: boolean
  readonly input: RefObject<HTMLInputElement | null>
}

/** PROPOSE: one field as before, plus more fields to see futures side by side. */
export function Propose({ label, moves, onChange, onSubmit, busy, input }: ProposeProps) {
  const count = filled(moves).length
  const set = (index: number, value: string) => onChange(moves.map((move, at) => (at === index ? value : move)))
  return (
    <form onSubmit={onSubmit} className={moves.length > 1 ? 'is-several' : ''}>
      <label htmlFor="move">{label}</label>
      <div className="moves">
        {moves.map((move, index) => (
          <div className="move-row" key={index}>
            <input
              id={index === 0 ? 'move' : `move-${index + 1}`} ref={index === 0 ? input : undefined} value={move}
              onChange={(event) => set(index, event.target.value)} maxLength={200} disabled={busy} autoComplete="off"
              placeholder={index === 0 ? 'What do you want to do?' : 'Or what else could you do?'} aria-label={index === 0 ? undefined : `Action ${index + 1}`}
            />
            {index > 0 && <button type="button" className="remove" onClick={() => onChange(moves.filter((_, at) => at !== index))} disabled={busy} aria-label={`Remove action ${index + 1}`}>×</button>}
          </div>
        ))}
        {moves.length < MAX_FUTURES && (
          <button type="button" className="add-future" onClick={() => onChange([...moves, ''])} disabled={busy}>+ ADD ANOTHER FUTURE</button>
        )}
      </div>
      <button type="submit" className="primary" disabled={busy || count === 0}>{count > 1 ? 'SEE THE FUTURES' : 'SEE THE FUTURE'}</button>
    </form>
  )
}

export interface FutureOption {
  readonly number: number
  readonly url: string | null
  readonly poster: string | null
  readonly caption: string
  readonly line: ReactNode
  /** Class of the outcome line, such as is-success or is-blocked. */
  readonly tone: string
  readonly cost: string
}
interface CompareProps {
  readonly options: readonly FutureOption[]
  readonly time: ReactNode
  readonly busy: boolean
  readonly onDo: (number: number) => void
  readonly onChangeMind: () => void
}

/** Two or three futures filmed from the same frame, side by side. One DO IT each, one CHANGE MY MIND for all. */
export function Compare({ options, time, busy, onDo, onChangeMind }: CompareProps) {
  return (
    <>
      <div className="futures">
        {options.map(({ number, url, poster, caption, line, tone, cost }) => (
          <article className="future-card" key={number}>
            <figure className="plate is-future">
              <video src={url ?? undefined} poster={poster ?? undefined} autoPlay muted playsInline aria-label={`Future ${number}`} />
              <p className="future-label">FUTURE PREVIEW — THIS HAS NOT HAPPENED YET</p>
              <figcaption><span>{caption}</span></figcaption>
            </figure>
            <p className={`outcome ${tone}`}>{line}</p>
            <p className="cost">{cost}</p>
            <button type="button" className="primary" onClick={() => onDo(number)} disabled={busy}>DO IT</button>
          </article>
        ))}
      </div>
      <div className="decide">
        <p className="decide-time">{time}</p>
        <button type="button" className="secondary" onClick={onChangeMind} disabled={busy}>CHANGE MY MIND</button>
      </div>
    </>
  )
}

/** Options that were not filmed, each with its own reason. */
export function NotFilmed({ refused }: { readonly refused: readonly Refused[] }) {
  if (refused.length === 0) return null
  return (
    <ul className="not-filmed" aria-label="Not filmed">
      {refused.map(({ input, error }, index) => <li key={index}><q>{input}</q> NOT FILMED. {error}</li>)}
    </ul>
  )
}
