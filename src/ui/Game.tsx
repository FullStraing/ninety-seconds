import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { changeMind, doIt, getFutureClip, loadPoster, seeFuture, seeThree } from './api.ts'
import type { ClipView, GameView } from './api.ts'
import { THINK_SECONDS } from '../engine/state.ts'
import type { World } from '../engine/types.ts'
import { FutureCards } from './FutureCards.tsx'
import { hintsOf } from './hints.ts'
import { Hud, LOW_GAUGE } from './Hud.tsx'
import { marksOf } from './marks.ts'
import { Decide, filled, NotFilmed, Propose } from './Propose.tsx'
import { Stage } from './Stage.tsx'
import { Waiting } from './Waiting.tsx'

interface Props {
  readonly first: GameView
  readonly onEnd: (game: GameView) => void
}
/** propose: the player types 1 to 3 actions. waiting: the futures are being made. decide: DO IT on one, or CHANGE MY MIND. */
type Phase = 'propose' | 'waiting' | 'decide' | 'deciding'
interface Shown extends ClipView {
  readonly future: number
}

const MAX_TIME = 90
const INTRO: Shown = { source: 'fallback', url: '/clips/intro.mp4', poster: '/posters/intro.jpg', future: 0 }
const PLACES: Record<World['location'], string> = {
  bedroom: 'BEDROOM', hallway: 'HALLWAY', bathroom: 'BATHROOM', kitchen_door: 'KITCHEN', window: 'WINDOW', balcony: 'BALCONY', outside: 'OUTSIDE',
}
const tagsOf = ({ flags }: World): readonly string[] =>
  [flags.called_rescue && 'RESCUE CALLED', flags.wet_towel && 'WET TOWEL', flags.door_sealed && 'DOOR SEALED', flags.signaled && 'SIGNALED', flags.window_open && 'WINDOW OPEN'].filter((tag) => tag !== false)
const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.')

export function Game({ first, onEnd }: Props) {
  const [game, setGame] = useState(first)
  const [phase, setPhase] = useState<Phase>('propose')
  /** What really happened last, and the futures the player is comparing, one per preview. */
  const [present, setPresent] = useState<Shown>(INTRO)
  const [futures, setFutures] = useState<readonly Shown[]>([])
  const [moves, setMoves] = useState<readonly string[]>([''])
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const { world, ending, history, previews, refused } = game
  const busy = phase === 'waiting' || phase === 'deciding'
  const isThree = game.three === 'choosing'

  useEffect(() => {
    if (phase !== 'propose') return
    input.current?.focus()
    input.current?.select() // after a refusal the next idea replaces the refused one
  }, [phase])

  const fail = (cause: unknown, back: Phase) => {
    setError(messageOf(cause))
    setPhase(back)
  }

  async function see(wanted: readonly string[]) {
    if (wanted.length === 0 || phase !== 'propose' || ending) return
    setError(null)
    setPhase('waiting')
    try {
      const next = await seeFuture(game.id, wanted)
      if (next.previews.length === 0) throw new Error('No future came back. Try again.')
      // All futures are filmed at the same time, and appear together with their clips, so the wait keeps the suspense.
      const shots = await Promise.all(next.previews.map(async ({ number }) => {
        const shot = await getFutureClip(next.id, number)
        await loadPoster(shot.poster)
        return { ...shot, future: number }
      }))
      setFutures(shots)
      setGame(next)
      setPhase('decide')
    } catch (cause) {
      fail(cause, 'propose')
    }
  }

  /** SHOW ME THREE FUTURES. The cards appear at once, and each film when it is ready. A film that never comes falls back on the server. */
  async function showThree() {
    if (phase !== 'propose' || ending || game.three !== 'ready') return
    setError(null)
    setPhase('waiting')
    try {
      const next = await seeThree(game.id)
      setGame(next)
      setPhase('decide')
      await Promise.all(next.previews.map(async ({ number }) => {
        const shot = await getFutureClip(next.id, number).catch(() => ({ ...present, url: '' }))
        await loadPoster(shot.poster)
        setFutures((old) => [...old, { ...shot, future: number }])
      }))
    } catch (cause) {
      fail(cause, 'propose')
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
      setGame(next)
      setMoves([''])
      setPhase('propose')
    } catch (cause) {
      fail(cause, 'decide')
    }
  }

  const isWatching = previews.length > 0 && (phase === 'decide' || phase === 'deciding')
  const isComparing = isWatching && (isThree || previews.length > 1)
  const preview = isWatching && !isComparing ? previews[0] : undefined
  const last = history.at(-1)
  const shown = (preview && futures[0]) || present
  const isOutOfTime = ending !== null && game.futures.at(-1)?.choice === 'discarded'
  const line = preview?.line ?? (isOutOfTime ? 'You spent the last seconds thinking.' : last?.line)
  const twist = preview ? preview.complication : last?.complication

  return (
    <main className={`game is-night ${world.oxygen < LOW_GAUGE ? 'is-choking' : ''}`} style={{ '--loss': 1 - world.oxygen / 100 } as CSSProperties}>
      <Stage clip={shown} photo={null} label={line ?? 'Smoke gathers in the bedroom'} isFuture={preview !== undefined} isDim={phase === 'waiting' || isComparing} />
      <Hud
        time={world.time_left_sec} maxTime={MAX_TIME} gauge={{ label: 'OXYGEN', value: world.oxygen }} place={PLACES[world.location]} tags={tagsOf(world)}
        next={preview ? { time: preview.after.time_left_sec, gauge: preview.after.oxygen } : null}
        marks={marksOf(game.futures, new Map(history.map(({ turn, outcome }) => [turn, outcome === 'success'])))} turn={world.turn} maxTurns={world.max_turns}
      />
      {phase === 'waiting' && <Waiting title="Looking ahead" />}
      {isComparing && (
        <FutureCards
          cards={previews.map((seen) => {
            const clip = futures.find(({ future }) => future === seen.number)
            return {
              number: seen.number, strategy: seen.strategy, action: seen.input, outcome: isThree ? null : seen.line,
              seconds: world.time_left_sec - seen.after.time_left_sec, gauge: world.oxygen - seen.after.oxygen, clip: clip && { url: clip.url || null, poster: clip.poster },
            }
          })}
          photo={present.poster} gaugeLabel="OXYGEN" busy={busy} onPick={(number) => decide(number)}
        />
      )}
      {phase !== 'waiting' && (
        <section className="dock">
          {preview && <p className="future-label" role="status">FUTURE</p>}
          {!isComparing && line && <p className="line" aria-live="polite">{line}{twist && <em> {twist}</em>}</p>}
          {ending && <button type="button" className="primary is-big" onClick={() => onEnd(game)} autoFocus>SEE YOUR REPORT</button>}
          {!ending && preview && (
            <Decide
              seconds={world.time_left_sec - preview.after.time_left_sec} gauge={world.oxygen - preview.after.oxygen} gaugeLabel="oxygen" thinkSeconds={THINK_SECONDS}
              busy={busy} onDo={() => decide(preview.number)} onChangeMind={() => decide(null)}
            />
          )}
          {isComparing && !isThree && <button type="button" className="secondary" onClick={() => decide(null)} disabled={busy}>CHANGE MY MIND <small>-{THINK_SECONDS}s</small></button>}
          {isWatching && <NotFilmed refused={refused} />}
          {!ending && !isWatching && <Propose moves={moves} onChange={setMoves} onSubmit={(event: FormEvent) => { event.preventDefault(); void see(filled(moves)) }} hints={hintsOf(game)} onHint={(hint) => see([hint])} busy={busy} input={input} three={game.three} onThree={showThree} />}
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      )}
    </main>
  )
}
