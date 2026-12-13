import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { getClip, loadPoster, IS_WEB_EDITION, sendMove } from './api.ts'
import type { ClipView, GameView } from './api.ts'
import { START } from '../engine/state.ts'
import { Hud, LOW_OXYGEN } from './Hud.tsx'

interface Props {
  readonly first: GameView
  readonly onEnd: (game: GameView) => void
}
type Phase = 'ready' | 'reading' | 'filming'
interface Shown extends ClipView {
  readonly seconds: number
}

/** Seconds since the player pressed ACT, shown while the move is read and filmed. */
function useStopwatch(running: boolean): number {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!running) return
    const started = Date.now()
    setSeconds(0)
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250)
    return () => clearInterval(timer)
  }, [running])
  return seconds
}

function Log({ game }: { readonly game: GameView }) {
  return (
    <aside className="log" aria-label="Incident log">
      <h2>INCIDENT LOG</h2>
      <ol>
        <li><time>T-90</time><p>You wake up to smoke. The kitchen next to the front door is on fire.</p></li>
        {game.history.map(({ turn, input, line, complication, outcome, after }) => (
          <li key={turn} className={`is-${outcome}`}>
            <time>T-{String(after.time_left_sec).padStart(2, '0')}</time>
            <p><q>{input}</q>{line}{complication && <em>{complication}</em>}</p>
          </li>
        ))}
      </ol>
    </aside>
  )
}

export function Game({ first, onEnd }: Props) {
  const [game, setGame] = useState(first)
  const [phase, setPhase] = useState<Phase>('ready')
  const [clip, setClip] = useState<Shown | null>(null)
  const [move, setMove] = useState('')
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const busy = phase !== 'ready'
  const waited = useStopwatch(busy)
  const { world, ending, history } = game
  const last = history.at(-1)

  useEffect(() => {
    if (busy) return
    input.current?.focus()
    input.current?.select() // after a refusal the next move replaces the refused one
  }, [busy])

  async function act(event: FormEvent) {
    event.preventDefault()
    const text = move.trim()
    if (!text || busy || ending) return
    const started = Date.now()
    setError(null)
    setPhase('reading')
    try {
      const next = await sendMove(game.id, text)
      setPhase('filming')
      const shot = await getClip(next.id, next.world.turn)
      await loadPoster(shot.poster)
      // The outcome appears together with its clip, so the wait keeps the suspense.
      setClip({ ...shot, seconds: Math.round((Date.now() - started) / 1000) })
      setGame(next)
      setMove('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
    } finally {
      setPhase('ready')
    }
  }

  return (
    <main className={`game ${world.oxygen < LOW_OXYGEN ? 'is-choking' : ''}`}>
      <Hud world={world} before={history.at(-2)?.after ?? START} />
      <section className="stage">
        <figure className={`plate ${busy ? 'is-waiting' : ''}`}>
          <video key={clip?.url ?? 'intro'} src={clip?.url ?? '/clips/intro.mp4'} poster={clip?.poster ?? '/posters/intro.jpg'} autoPlay muted playsInline aria-label={last?.line ?? 'You wake up to smoke'} />
          {busy && !IS_WEB_EDITION && (
            <div className="waiting" role="status">
              <b>{phase === 'reading' ? 'DECIDING WHAT HAPPENS' : 'FASTPAN2 IS FILMING IT'}</b>
              <span>{waited}s</span>
              <q>{move}</q>
            </div>
          )}
          <figcaption>
            <span>{clip ? (clip.source === 'live' ? `LIVE FASTPAN2 CLIP, ${clip.seconds}s AFTER YOUR MOVE` : 'STORED FASTPAN2 CLIP') : 'BEDROOM'}</span>
            <span>DECISION {Math.min(world.turn + (ending ? 0 : 1), world.max_turns)} OF {world.max_turns}</span>
          </figcaption>
        </figure>
        <p className={`outcome is-${last?.outcome ?? 'start'}`} aria-live="polite">{last ? last.line : 'The kitchen next to the front door is on fire. You are on the fifth floor. What do you do?'}{last?.complication && <em> {last.complication}</em>}</p>
        {ending
          ? <button type="button" className="primary" onClick={() => onEnd(game)} autoFocus>READ THE REPORT</button>
          : (
            <form onSubmit={act}>
              <label htmlFor="move">WHAT DO YOU DO?</label>
              <input id="move" ref={input} value={move} onChange={(event) => setMove(event.target.value)} maxLength={200} disabled={busy} autoComplete="off" placeholder="Type anything" />
              <button type="submit" className="primary" disabled={busy || !move.trim()}>ACT</button>
            </form>
          )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <Log game={game} />
    </main>
  )
}
