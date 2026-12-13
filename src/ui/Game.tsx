import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { changeMind, doIt, getFutureClip, loadPoster, IS_WEB_EDITION, seeFuture, seeThree } from './api.ts'
import type { ClipView, GameView, Preview } from './api.ts'
import { THINK_SECONDS } from '../engine/state.ts'
import type { World } from '../engine/types.ts'
import { useStopwatch } from './useStopwatch.ts'
import { Hud, LOW_OXYGEN } from './Hud.tsx'
import { Log } from './Log.tsx'
import { ThreeFutures, ThreeFuturesButton } from './ThreeFutures.tsx'
import { Compare, filled, NotFilmed, Propose } from './Futures.tsx'

interface Props {
  readonly first: GameView
  readonly onEnd: (game: GameView) => void
}
/** propose: the player types 1 to 3 actions. reading and filming: the futures are being made. decide: DO IT on one, or CHANGE MY MIND. */
type Phase = 'propose' | 'reading' | 'filming' | 'decide' | 'deciding'
interface Shown extends ClipView {
  readonly seconds: number
  readonly future: number
}

const INTRO: Shown = { source: 'fallback', url: '/clips/intro.mp4', poster: '/posters/intro.jpg', seconds: 0, future: 0 }
const costOf = (before: World, after: World): string => `-${before.time_left_sec - after.time_left_sec}s · -${before.oxygen - after.oxygen}% O2`

function caption(clip: Shown, isFuture: boolean): string {
  if (clip === INTRO) return 'BEDROOM'
  const kind = clip.source === 'live' ? `LIVE FASTPAN2 CLIP, ${clip.seconds}s AFTER YOU ASKED` : 'FASTPAN2 CLIP, FILMED IN ADVANCE'
  return isFuture ? `FUTURE ${clip.future} · ${kind}` : kind
}

export function Game({ first, onEnd }: Props) {
  const [game, setGame] = useState(first)
  const [phase, setPhase] = useState<Phase>('propose')
  /** What really happened last, and the futures the player is comparing, one per preview. */
  const [present, setPresent] = useState<Shown>(INTRO)
  const [futures, setFutures] = useState<readonly Shown[]>([])
  const [change, setChange] = useState('')
  const [moves, setMoves] = useState<readonly string[]>([''])
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const busy = phase === 'reading' || phase === 'filming' || phase === 'deciding'
  const { world, ending, history, previews, refused } = game
  const choosing = game.three === 'choosing'
  const waited = useStopwatch(phase === 'reading' || phase === 'filming' || (choosing && futures.length < previews.length))
  const last = history.at(-1)
  const asked = filled(moves)

  useEffect(() => {
    if (phase !== 'propose') return
    input.current?.focus()
    input.current?.select() // after a refusal the next idea replaces the refused one
  }, [phase])

  async function see(event: FormEvent) {
    event.preventDefault()
    if (asked.length === 0 || phase !== 'propose' || ending) return
    const started = Date.now()
    setError(null)
    setPhase('reading')
    try {
      const next = await seeFuture(game.id, asked)
      if (next.previews.length === 0) throw new Error('No future came back. Try again.')
      setPhase('filming')
      // All futures are filmed at the same time, and appear together with their clips, so the wait keeps the suspense.
      const shots = await Promise.all(next.previews.map(async ({ number }) => {
        const shot = await getFutureClip(next.id, number)
        await loadPoster(shot.poster)
        return { ...shot, future: number }
      }))
      const seconds = Math.round((Date.now() - started) / 1000)
      setFutures(shots.map((shot) => ({ ...shot, seconds })))
      setGame(next)
      setPhase('decide')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('propose')
    }
  }

  /** SHOW ME THREE FUTURES. The cards appear at once, and each film when it is ready. A film that never comes falls back on the server. */
  async function showThree() {
    if (phase !== 'propose' || ending || game.three !== 'ready') return
    const started = Date.now()
    setError(null)
    setPhase('reading')
    try {
      const next = await seeThree(game.id)
      setGame(next)
      setPhase('decide')
      await Promise.all(next.previews.map(async ({ number }) => {
        const shot = await getFutureClip(next.id, number).catch(() => ({ ...present, url: '' }))
        await loadPoster(shot.poster)
        setFutures((old) => [...old, { ...shot, future: number, seconds: Math.round((Date.now() - started) / 1000) }])
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('propose')
    }
  }

  /** DO IT on the future with this number, or CHANGE MY MIND on all of them with null. */
  async function decide(take: number | null) {
    const chosen = futures.find(({ future }) => future === take)
    if (phase !== 'decide' || futures.length === 0) return
    setError(null)
    setPhase('deciding')
    try {
      const next = await (take === null ? changeMind(game.id) : doIt(game.id, take))
      // DO IT keeps the same clip on screen: the future becomes the present without filming again.
      if (chosen?.url) setPresent(chosen)
      setFutures([])
      setChange(take !== null ? costOf(world, next.world) : `-${world.time_left_sec - next.world.time_left_sec}s thinking`)
      setGame(next)
      setMoves([''])
      setPhase('propose')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('decide')
    }
  }

  const watching = !choosing && futures.length > 0 && previews.length > 0
  const comparing = watching && previews.length > 1
  const preview: Preview | undefined = previews[0]
  const shown = (watching && futures[0]) || present
  const costLine = (seen: Preview) => `Doing it costs ${world.time_left_sec - seen.after.time_left_sec}s and ${world.oxygen - seen.after.oxygen}% O2.`
  const outOfTime = ending !== null && game.futures.at(-1)?.choice === 'discarded'
  const story = outOfTime
    ? <>You spent the last seconds thinking. {ending.startsWith('failed') ? 'The smoke fills your lungs. You do not get back up.' : 'A flashlight cuts through the smoke. They found you.'}</>
    : watching && preview
    ? <>If you do it: {preview.line}{preview.complication && <em> {preview.complication}</em>}</>
    : <>{last ? last.line : 'The kitchen next to the front door is on fire. You are on the fifth floor. Propose an action, and see its future before you decide.'}{last?.complication && <em> {last.complication}</em>}</>

  return (
    <main className={`game ${world.oxygen < LOW_OXYGEN ? 'is-choking' : ''}`}>
      <Hud world={world} change={change} />
      {choosing && <section className="stage is-comparing">
        <ThreeFutures
          cards={previews.map((seen) => {
            const clip = futures.find(({ future }) => future === seen.number)
            return {
              number: seen.number, strategy: seen.strategy ?? 'fast', action: seen.input, outcome: seen.line,
              cost: `${world.time_left_sec - seen.after.time_left_sec}s · ${world.oxygen - seen.after.oxygen}% O2`, clip: clip && { url: clip.url || null, poster: clip.poster },
            }
          })}
          photo={present.poster} waited={waited} busy={busy} onLive={(number) => decide(number)}
          source={futures.some(({ source }) => source === 'fallback') ? 'These are FastPAN2 clips filmed in advance.' : 'Filmed live by FastPAN2 from this moment.'}
        />
        {error && <p className="error" role="alert">{error}</p>}
      </section>}
      {!choosing && <section className={`stage ${comparing ? 'is-comparing' : ''}`}>
        {!comparing && <figure className={`plate ${busy ? 'is-waiting' : ''} ${watching ? 'is-future' : ''}`}>
          <video key={shown.url} src={shown.url} poster={shown.poster} autoPlay muted playsInline aria-label={watching && preview ? `Future: ${preview.line}` : last?.line ?? 'You wake up to smoke'} />
          {watching && <p className="future-label" role="status">FUTURE PREVIEW — THIS HAS NOT HAPPENED YET</p>}
          {(phase === 'reading' || phase === 'filming') && !IS_WEB_EDITION && (
            <div className="waiting" role="status">
              <b>{phase === 'reading' ? 'DECIDING WHAT WOULD HAPPEN' : asked.length > 1 ? `FASTPAN2 IS FILMING ${asked.length} FUTURES` : 'FASTPAN2 IS FILMING THE FUTURE'}</b>
              <span>{waited}s</span>
              {asked.map((text, index) => <q key={index}>{text}</q>)}
            </div>
          )}
          <figcaption>
            <span>{caption(shown, watching)}</span>
            <span>DECISION {Math.min(world.turn + (ending ? 0 : 1), world.max_turns)} OF {world.max_turns}</span>
          </figcaption>
        </figure>}
        {comparing && (
          <Compare
            options={previews.map((seen, index) => {
              const clip = futures[index] ?? present
              return {
                number: seen.number, url: clip.url, poster: clip.poster, caption: caption(clip, true), tone: `is-${seen.outcome}`, cost: costLine(seen),
                line: <>If you do it: {seen.line}{seen.complication && <em> {seen.complication}</em>}</>,
              }
            })}
            time={<><b>{world.time_left_sec}s LEFT.</b> DECISION {Math.min(world.turn + 1, world.max_turns)} OF {world.max_turns}. Changing your mind about all of them costs {THINK_SECONDS}s.</>}
            busy={busy} onDo={(number) => decide(number)} onChangeMind={() => decide(null)}
          />
        )}
        {!comparing && <p className={`outcome is-${watching && preview ? preview.outcome : last?.outcome ?? 'start'}`} aria-live="polite">{story}</p>}
        {ending && <button type="button" className="primary" onClick={() => onEnd(game)} autoFocus>READ THE REPORT</button>}
        {!ending && watching && !comparing && preview && (
          <div className="decide">
            <p className="decide-time">
              <b>{world.time_left_sec}s LEFT.</b> {costLine(preview)} Changing your mind costs {THINK_SECONDS}s.
            </p>
            <button type="button" className="primary" onClick={() => decide(preview.number)} disabled={busy} autoFocus>DO IT</button>
            <button type="button" className="secondary" onClick={() => decide(null)} disabled={busy}>CHANGE MY MIND</button>
          </div>
        )}
        {!ending && watching && <NotFilmed refused={refused} />}
        {!ending && !watching && <ThreeFuturesButton state={game.three} disabled={busy} onShow={showThree} />}
        {!ending && !watching && (
          <Propose label="PROPOSE AN ACTION. YOU WILL SEE ITS FUTURE FIRST." moves={moves} onChange={setMoves} onSubmit={see} busy={busy} input={input} />
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>}
      <Log game={game} />
    </main>
  )
}
