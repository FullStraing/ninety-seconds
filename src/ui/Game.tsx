import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { changeMind, doIt, getFutureClip, loadPoster, IS_WEB_EDITION, seeFuture } from './api.ts'
import type { ClipView, GameView } from './api.ts'
import { THINK_SECONDS } from '../engine/state.ts'
import type { World } from '../engine/types.ts'
import { useStopwatch } from './useStopwatch.ts'
import { Hud, LOW_OXYGEN } from './Hud.tsx'
import { Log } from './Log.tsx'

interface Props {
  readonly first: GameView
  readonly onEnd: (game: GameView) => void
}
/** propose: the player types an action. reading and filming: the future is being made. decide: DO IT or CHANGE MY MIND. */
type Phase = 'propose' | 'reading' | 'filming' | 'decide' | 'deciding'
interface Shown extends ClipView {
  readonly seconds: number
  readonly future: number
}

const INTRO: Shown = { source: 'fallback', url: '/clips/intro.mp4', poster: '/posters/intro.jpg', seconds: 0, future: 0 }
const costOf = (before: World, after: World): string => `-${before.time_left_sec - after.time_left_sec}s · -${before.oxygen - after.oxygen}% O2`

function caption(clip: Shown, isFuture: boolean): string {
  if (clip === INTRO) return 'BEDROOM'
  const kind = clip.source === 'live' ? `LIVE FASTPAN2 CLIP, ${clip.seconds}s AFTER YOU ASKED` : 'STORED FASTPAN2 CLIP'
  return isFuture ? `FUTURE ${clip.future} · ${kind}` : kind
}

export function Game({ first, onEnd }: Props) {
  const [game, setGame] = useState(first)
  const [phase, setPhase] = useState<Phase>('propose')
  /** What really happened last, and the future the player is watching. */
  const [present, setPresent] = useState<Shown>(INTRO)
  const [future, setFuture] = useState<Shown | null>(null)
  const [change, setChange] = useState('')
  const [move, setMove] = useState('')
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const busy = phase === 'reading' || phase === 'filming' || phase === 'deciding'
  const waited = useStopwatch(phase === 'reading' || phase === 'filming')
  const { world, ending, history, preview } = game
  const last = history.at(-1)
  const shown = future ?? present

  useEffect(() => {
    if (phase !== 'propose') return
    input.current?.focus()
    input.current?.select() // after a refusal the next idea replaces the refused one
  }, [phase])

  async function see(event: FormEvent) {
    event.preventDefault()
    const text = move.trim()
    if (!text || phase !== 'propose' || ending) return
    const started = Date.now()
    setError(null)
    setPhase('reading')
    try {
      const next = await seeFuture(game.id, text)
      if (!next.preview) throw new Error('No future came back. Try again.')
      setPhase('filming')
      const shot = await getFutureClip(next.id, next.preview.number)
      await loadPoster(shot.poster)
      // The future appears together with its clip, so the wait keeps the suspense.
      setFuture({ ...shot, seconds: Math.round((Date.now() - started) / 1000), future: next.preview.number })
      setGame(next)
      setPhase('decide')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('propose')
    }
  }

  async function decide(take: boolean) {
    if (phase !== 'decide' || !future) return
    setError(null)
    setPhase('deciding')
    try {
      const next = await (take ? doIt(game.id) : changeMind(game.id))
      // DO IT keeps the same clip on screen: the future becomes the present without filming again.
      if (take) setPresent(future)
      setFuture(null)
      setChange(take ? costOf(world, next.world) : `-${world.time_left_sec - next.world.time_left_sec}s thinking`)
      setGame(next)
      setMove('')
      setPhase('propose')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('decide')
    }
  }

  const watching = future !== null && preview !== null
  const outOfTime = ending !== null && game.futures.at(-1)?.choice === 'discarded'
  const story = outOfTime
    ? <>You spent the last seconds thinking. {ending.startsWith('failed') ? 'The smoke fills your lungs. You do not get back up.' : 'A flashlight cuts through the smoke. They found you.'}</>
    : watching
    ? <>If you do it: {preview.line}{preview.complication && <em> {preview.complication}</em>}</>
    : <>{last ? last.line : 'The kitchen next to the front door is on fire. You are on the fifth floor. Propose an action, and see its future before you decide.'}{last?.complication && <em> {last.complication}</em>}</>

  return (
    <main className={`game ${world.oxygen < LOW_OXYGEN ? 'is-choking' : ''}`}>
      <Hud world={world} change={change} />
      <section className="stage">
        <figure className={`plate ${busy ? 'is-waiting' : ''} ${watching ? 'is-future' : ''}`}>
          <video key={shown.url} src={shown.url} poster={shown.poster} autoPlay muted playsInline aria-label={watching ? `Future: ${preview.line}` : last?.line ?? 'You wake up to smoke'} />
          {watching && <p className="future-label" role="status">FUTURE PREVIEW — THIS HAS NOT HAPPENED YET</p>}
          {(phase === 'reading' || phase === 'filming') && !IS_WEB_EDITION && (
            <div className="waiting" role="status">
              <b>{phase === 'reading' ? 'DECIDING WHAT WOULD HAPPEN' : 'FASTPAN2 IS FILMING THE FUTURE'}</b>
              <span>{waited}s</span>
              <q>{move}</q>
            </div>
          )}
          <figcaption>
            <span>{caption(shown, watching)}</span>
            <span>DECISION {Math.min(world.turn + (ending ? 0 : 1), world.max_turns)} OF {world.max_turns}</span>
          </figcaption>
        </figure>
        <p className={`outcome is-${watching ? preview.outcome : last?.outcome ?? 'start'}`} aria-live="polite">{story}</p>
        {ending && <button type="button" className="primary" onClick={() => onEnd(game)} autoFocus>READ THE REPORT</button>}
        {!ending && watching && (
          <div className="decide">
            <p className="decide-time">
              <b>{world.time_left_sec}s LEFT.</b> Doing it costs {world.time_left_sec - preview.after.time_left_sec}s and {world.oxygen - preview.after.oxygen}% O2. Changing your mind costs {THINK_SECONDS}s.
            </p>
            <button type="button" className="primary" onClick={() => decide(true)} disabled={busy} autoFocus>DO IT</button>
            <button type="button" className="secondary" onClick={() => decide(false)} disabled={busy}>CHANGE MY MIND</button>
          </div>
        )}
        {!ending && !watching && (
          <form onSubmit={see}>
            <label htmlFor="move">PROPOSE AN ACTION. YOU WILL SEE ITS FUTURE FIRST.</label>
            <input id="move" ref={input} value={move} onChange={(event) => setMove(event.target.value)} maxLength={200} disabled={busy} autoComplete="off" placeholder="What do you want to do?" />
            <button type="submit" className="primary" disabled={busy || !move.trim()}>SEE THE FUTURE</button>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <Log game={game} />
    </main>
  )
}
