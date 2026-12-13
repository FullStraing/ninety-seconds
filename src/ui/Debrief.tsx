import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Debrief as Review, Ending } from '../engine/types.ts'
import { getDebrief, IS_WEB_EDITION } from './api.ts'
import type { GameView } from './api.ts'
import { Waiting } from './Waiting.tsx'

interface Props {
  readonly game: GameView
  readonly onAgain: () => void
  readonly onHome: () => void
}

const STAMPS: Record<Ending, string> = { escaped_window: 'ESCAPED', rescued: 'RESCUED', failed_smoke: 'DID NOT MAKE IT', failed_fire: 'DID NOT MAKE IT' }

function shareLink(ending: Ending, score: number): string {
  const result = ending.startsWith('failed') ? 'I did not make it out' : 'I made it out alive'
  const text = `What if you could see the future of your decision before you make it? I played 90 SECONDS: FastPAN2 showed me what happens next, then I decided. ${result}, ${score}/100. Would you survive? @IFM_AI #FastPAN2 #WorldModels`
  const page = IS_WEB_EDITION ? `&url=${encodeURIComponent(window.location.origin)}` : ''
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}${page}`
}

const Steps = ({ review }: { readonly review: Review }) => (
  <ol className="steps">
    {review.decisions.map(({ turn, player_did, assessment, why, better }) => (
      <li key={turn} className={`is-${assessment}`}><h2>{player_did}</h2><p>{assessment === 'good' ? why : better || why}</p></li>
    ))}
  </ol>
)

export function Debrief({ game, onAgain, onHome }: Props) {
  const [review, setReview] = useState<Review | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { ending, id } = game

  useEffect(() => {
    let current = true
    getDebrief(id).then(
      (answer) => { if (current) setReview(answer) },
      (cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'The report could not be loaded.') },
    )
    return () => { current = false }
  }, [id])

  if (!ending) return null
  return (
    <main className={`debrief ${ending.startsWith('failed') ? 'is-lost' : 'is-won'}`}>
      <header>
        <h1 className={`stamp ${ending.startsWith('failed') ? 'is-fatal' : 'is-good'}`}>{STAMPS[ending]}</h1>
        {review && <p className="score" aria-label={`Score ${review.score} of 100`}>{review.score}</p>}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {!review && !error && <Waiting title="Your report" />}
      {review && <>
        <ul className="parts" aria-label="How the score adds up">
          {review.score_parts.map(({ label, points, max }) => (
            <li key={label} style={{ '--share': max > 0 ? points / max : 0 } as CSSProperties}><span>{label}</span><b>{points}</b><i aria-hidden="true" /></li>
          ))}
        </ul>
        <Steps review={review} />
        <blockquote>{review.real_world_rule}</blockquote>
      </>}
      <footer>
        <button type="button" className="primary" onClick={onAgain}>PLAY AGAIN</button>
        <button type="button" className="secondary" onClick={onHome}>LEVELS</button>
        {review && <a className="secondary" href={shareLink(ending, review.score)} target="_blank" rel="noreferrer">SHARE</a>}
        <small>A game, not safety training.</small>
      </footer>
    </main>
  )
}
