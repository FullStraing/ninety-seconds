import { useEffect, useState } from 'react'
import type { Debrief as Review, Ending } from '../engine/types.ts'
import { getDebrief, IS_WEB_EDITION } from './api.ts'
import type { GameView } from './api.ts'

interface Props {
  readonly game: GameView
  readonly onAgain: () => void
}

const STAMPS: Record<Ending, string> = { escaped_window: 'ESCAPED', rescued: 'RESCUED', failed_smoke: 'DID NOT MAKE IT', failed_fire: 'DID NOT MAKE IT' }

function shareLink(ending: Ending, score: number): string {
  const result = ending.startsWith('failed') ? 'I did not make it out' : 'I made it out alive'
  const text = `What if you could see the future of your decision before you make it? 🔥 I played 90 SECONDS: FastPAN2 showed me what happens next, then I decided. ${result}, ${score}/100. Would you survive? @IFM_AI #FastPAN2 #WorldModels`
  const page = IS_WEB_EDITION ? `&url=${encodeURIComponent(window.location.origin)}` : ''
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}${page}`
}

export function Debrief({ game, onAgain }: Props) {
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
    <main className="debrief">
      <header>
        <div>
          <h1 className={`stamp ${ending.startsWith('failed') ? 'is-fatal' : 'is-good'}`}>{STAMPS[ending]}</h1>
          <p className="lead">{review?.verdict ?? (error ? '' : 'The instructor is reviewing your decisions.')}</p>
        </div>
        <p className="score" aria-label="Score">{review?.score ?? '--'}<small>/100</small></p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {review && (
        <>
          <ul className="parts" aria-label="How the score adds up">
            {review.score_parts.map(({ label, points, max }) => <li key={label}><span>{label}</span><b>{points}/{max}</b></li>)}
          </ul>
          <p className="futures-stat">Futures checked: {review.futures_checked}. Disasters avoided: {review.disasters_avoided}.</p>
          {review.three && <p className="three-note"><b>Futures seen: {review.three.seen}. Future lived: {review.three.lived.toLowerCase()}.</b> {review.three.note}</p>}
          <table>
            <thead><tr><th>#</th><th>You did</th><th>Assessment</th><th>Why</th><th>Better</th></tr></thead>
            <tbody>
              {review.decisions.map(({ turn, player_did, assessment, why, better, foresight }) => (
                <tr key={turn}><td>{turn}</td><td>{player_did}</td><td><b className={`is-${assessment}`}>{assessment}</b></td><td>{why}{foresight && <em className="foresight">{foresight}</em>}</td><td>{better}</td></tr>
              ))}
              {review.avoided.map(({ at, input, note }) => (
                <tr key={`avoided-${at}-${input}`} className="is-avoided"><td>T-{at}</td><td>{input}</td><td><b className="is-good">avoided</b></td><td>{note}</td><td /></tr>
              ))}
            </tbody>
          </table>
          <section className="lessons">
            <div><h2>TAKE THREE THINGS WITH YOU</h2><ul>{review.top_3_lessons.map((lesson) => <li key={lesson}>{lesson}</li>)}</ul></div>
            <blockquote>{review.real_world_rule}</blockquote>
          </section>
        </>
      )}
      <footer>
        <button type="button" className="primary" onClick={onAgain}>PLAY AGAIN</button>
        {review && <a className="secondary" href={shareLink(ending, review.score)} target="_blank" rel="noreferrer">SHARE RESULT</a>}
        <p>A game, not fire safety training. Follow your local fire service.</p>
      </footer>
    </main>
  )
}
