import type { ReactNode } from 'react'
import { STRATEGY_LABELS } from '../engine/strategies.ts'
import type { Strategy, ThreeFutures as State } from '../engine/strategies.ts'

interface ButtonProps {
  readonly state: State
  readonly disabled: boolean
  readonly onShow: () => void
}
/** Once in a game, because it films three clips. */
export function ThreeFuturesButton({ state, disabled, onShow }: ButtonProps) {
  const isUsed = state !== 'ready'
  return (
    <button type="button" className="three-button" onClick={onShow} disabled={disabled || isUsed}>
      <b>{isUsed ? 'THREE FUTURES USED' : 'SHOW ME THREE FUTURES'}</b>
      <span>{isUsed ? '0 LEFT' : '1 LEFT'}</span>
    </button>
  )
}

/** The last picture of the place with smoke drifting over it, so a card is never black or empty. */
export function Smoke({ photo, children }: { readonly photo: string | null; readonly children?: ReactNode }) {
  return (
    <div className="smoke" style={photo ? { backgroundImage: `url("${photo}")` } : undefined}>
      <i aria-hidden="true" /><i aria-hidden="true" />
      {children && <p>{children}</p>}
    </div>
  )
}

export interface FutureCard {
  readonly number: number
  readonly strategy: Strategy
  readonly action: string
  readonly cost: string
  /** Told only when there is no film of it. */
  readonly outcome: string
  /** What can be seen in the film, when it is known. */
  readonly seen?: string | null
  /** undefined: still being filmed. A clip without a url could not be filmed. */
  readonly clip: { readonly url: string | null; readonly poster: string | null } | undefined
}
interface Props {
  readonly cards: readonly FutureCard[]
  readonly photo: string | null
  /** Where the clips come from, said honestly. */
  readonly source: string
  readonly waited: number
  /** The films are stored: nothing is being made while the player waits. */
  readonly recorded?: boolean
  readonly busy: boolean
  readonly onLive: (number: number) => void
}

/** Three possible futures of the same moment. The player chooses the one that happens. */
export function ThreeFutures({ cards, photo, source, waited, recorded = false, busy, onLive }: Props) {
  const isFilming = cards.some(({ clip }) => clip === undefined)
  return (
    <section className="three" aria-label="Three futures">
      <p className="three-lead">FastPAN2 shows you three futures. Choose the one you survive.</p>
      {cards.some(({ seen }) => seen) && <p className="three-how">It gets one moment and one action. It plays out the rest.</p>}
      <div className="three-cards">
        {cards.map(({ number, strategy, action, cost, outcome, seen, clip }) => (
          <article className={`three-card is-${strategy}`} key={number}>
            <figure className="plate is-future">
              {clip?.url
                ? <video src={clip.url} poster={clip.poster ?? photo ?? undefined} autoPlay muted loop playsInline aria-label={`${STRATEGY_LABELS[strategy]}: ${action}`} />
                : <Smoke photo={photo}>{clip ? outcome : recorded ? 'Looking into the future...' : 'Filming three futures...'}</Smoke>}
              <p className="future-label">FUTURE PREVIEW — THIS HAS NOT HAPPENED YET</p>
            </figure>
            <h2>{STRATEGY_LABELS[strategy]}</h2>
            <p className="three-action">{action}.</p>
            {seen && clip?.url && <p className="three-seen"><b>FASTPAN2 SHOWED</b>{seen}</p>}
            <p className="cost">{cost}</p>
            <button type="button" className="primary" onClick={() => onLive(number)} disabled={busy || isFilming}>LIVE THIS FUTURE</button>
          </article>
        ))}
      </div>
      <p className="three-foot" role="status">{isFilming ? (recorded ? 'One moment, three futures.' : `FastPAN2 is filming all three at once. ${waited}s`) : `${source} Only one of them will happen.`}</p>
    </section>
  )
}
