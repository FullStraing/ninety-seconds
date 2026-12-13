import type { CSSProperties } from 'react'
import { STRATEGY_LABELS } from '../engine/strategies.ts'
import type { Strategy } from '../engine/strategies.ts'
import { Smoke } from './Stage.tsx'
import { Tip } from './Waiting.tsx'

export interface FutureCard {
  readonly number: number
  /** Set when the game proposed this future itself. */
  readonly strategy: Strategy | null
  readonly action: string
  /** How it ends. Left out when the film is the only hint. */
  readonly outcome: string | null
  readonly seconds: number
  readonly gauge: number
  /** undefined: still being filmed. A clip without a url could not be filmed. */
  readonly clip: { readonly url: string | null; readonly poster: string | null } | undefined
}
interface Props {
  readonly cards: readonly FutureCard[]
  readonly photo: string | null
  readonly gaugeLabel: string
  readonly busy: boolean
  readonly onPick: (number: number) => void
}

const Cost = ({ label, value, unit, max }: { readonly label: string; readonly value: number; readonly unit: string; readonly max: number }) => (
  <p className="cost" style={{ '--share': max > 0 ? Math.max(0, value) / max : 0 } as CSSProperties}><span>{label}</span><i aria-hidden="true" /><b>-{value}{unit}</b></p>
)

/** Two or three possible futures of the same moment, side by side. The player chooses the one that happens. */
export function FutureCards({ cards, photo, gaugeLabel, busy, onPick }: Props) {
  const isFilming = cards.some(({ clip }) => clip === undefined)
  const mostSeconds = Math.max(...cards.map(({ seconds }) => seconds))
  const mostGauge = Math.max(...cards.map(({ gauge }) => gauge))
  return (
    <section className="cards" aria-label="Possible futures">
      {/* The advice and the title share one place, so the cards never move. */}
      <div className="cards-head">{isFilming ? <Tip /> : <h2>Choose your future</h2>}</div>
      <div className={`cards-row is-${cards.length}`}>
        {cards.map(({ number, strategy, action, outcome, seconds, gauge, clip }) => (
          <article className={`card ${strategy ? `is-${strategy}` : ''}`} key={number}>
            <figure>
              {clip?.url
                ? <video src={clip.url} poster={clip.poster ?? photo ?? undefined} autoPlay muted loop playsInline aria-label={action} />
                : <Smoke photo={photo} isBusy={!clip} />}
              {strategy && <figcaption>{STRATEGY_LABELS[strategy]}</figcaption>}
            </figure>
            <h3>{action}</h3>
            {outcome && <p className="card-outcome">{outcome}</p>}
            <Cost label="TIME" value={seconds} unit="s" max={mostSeconds} />
            <Cost label={gaugeLabel} value={gauge} unit="%" max={mostGauge} />
            <button type="button" className="primary" onClick={() => onPick(number)} disabled={busy || isFilming}>LIVE IT</button>
          </article>
        ))}
      </div>
    </section>
  )
}
