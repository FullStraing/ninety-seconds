import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { MAX_TURNS, THINK_SECONDS, TURN_SECONDS } from '../level/types.ts'
import { doLevelFuture, dropLevelFuture, getLevelClip, getLevelFutureClip, levelNow, levelPhoto, loadPoster, seeLevelFuture, seeThreeLevel } from './api.ts'
import type { LevelClipView, LevelSummary } from './api.ts'
import { FutureCards } from './FutureCards.tsx'
import { Hud, LOW_GAUGE } from './Hud.tsx'
import { marksOf } from './marks.ts'
import { Decide, filled, NotFilmed, Propose } from './Propose.tsx'
import { Stage } from './Stage.tsx'
import { Waiting } from './Waiting.tsx'

interface Props {
  readonly first: LevelSummary
  readonly onEnd: (level: LevelSummary) => void
}
/** opening: the danger starts in the player's photo. propose, then waiting for the future, then decide. */
type Phase = 'opening' | 'propose' | 'waiting' | 'decide' | 'deciding'
interface Shown extends LevelClipView {
  readonly future: number
}

const MAX_TIME = MAX_TURNS * TURN_SECONDS
const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
const waitFor = async (clip: Promise<LevelClipView>): Promise<LevelClipView> => {
  const shot = await clip
  if (shot.poster) await loadPoster(shot.poster)
  return shot
}

/** A level made from photos. Every action is filmed as a future from the player's own place before the player decides. */
export function LevelGame({ first, onEnd }: Props) {
  const [level, setLevel] = useState(first)
  const [phase, setPhase] = useState<Phase>('opening')
  const [present, setPresent] = useState<LevelClipView | null>(null)
  /** One clip per future the player is comparing, in the order the films are ready. */
  const [futures, setFutures] = useState<readonly Shown[]>([])
  const [moves, setMoves] = useState<readonly string[]>([''])
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const isWaiting = phase === 'opening' || phase === 'waiting'
  const busy = isWaiting || phase === 'deciding'

  useEffect(() => {
    let current = true
    waitFor(getLevelClip(first.id, 0))
      .then((shot) => { if (current && shot.url) setPresent(shot) })
      .catch((cause: unknown) => { if (current) setError(messageOf(cause)) })
      .finally(() => { if (current) setPhase('propose') })
    return () => { current = false }
  }, [first.id])
  useEffect(() => {
    if (phase !== 'propose') return
    input.current?.focus()
    input.current?.select()
  }, [phase])

  const fail = (cause: unknown, back: Phase) => {
    setError(messageOf(cause))
    setPhase(back)
  }

  async function see(wanted: readonly string[]) {
    if (wanted.length === 0 || phase !== 'propose') return
    setError(null)
    setPhase('waiting')
    try {
      const next = await seeLevelFuture(level.id, wanted)
      const seen = next.game?.previews ?? []
      if (seen.length === 0) throw new Error('No future came back. Try again.')
      // All futures are filmed at the same time from the same frame, and appear together.
      setFutures(await Promise.all(seen.map(async ({ number }) => ({ ...await waitFor(getLevelFutureClip(next.id, number)), future: number }))))
      setLevel(next)
      setPhase('decide')
    } catch (cause) {
      fail(cause, 'propose')
    }
  }

  /** SHOW ME THREE FUTURES. The cards appear at once, and each film when it is ready. */
  async function showThree() {
    if (phase !== 'propose' || level.game?.three !== 'ready') return
    setError(null)
    setPhase('waiting')
    try {
      const next = await seeThreeLevel(level.id)
      setLevel(next)
      setPhase('decide')
      await Promise.all((next.game?.previews ?? []).map(async ({ number }) => {
        const shot = await waitFor(getLevelFutureClip(next.id, number)).catch(() => ({ url: null, poster: null }))
        setFutures((old) => [...old, { ...shot, future: number }])
      }))
    } catch (cause) {
      fail(cause, 'propose')
    }
  }

  /** DO IT on the future with this number, or CHANGE MY MIND on all of them with null. */
  async function decide(take: number | null) {
    if (phase !== 'decide') return
    const chosen = futures.find(({ future }) => future === take)
    setError(null)
    setPhase('deciding')
    try {
      const next = await (take === null ? dropLevelFuture(level.id) : doLevelFuture(level.id, take))
      // DO IT keeps the same clip: the future becomes the present without filming again.
      if (chosen?.url) setPresent(chosen)
      setFutures([])
      setLevel(next)
      setMoves([''])
      setPhase('propose')
    } catch (cause) {
      fail(cause, 'decide')
    }
  }

  const { game } = level
  if (!game) return null
  const { world, history, ending, previews, refused } = game
  const isThree = game.three === 'choosing'
  const isWatching = previews.length > 0 && (phase === 'decide' || phase === 'deciding')
  const isComparing = isWatching && (isThree || previews.length > 1)
  const preview = isWatching && !isComparing ? previews[0] : undefined
  const isOutOfTime = ending !== null && game.futures.at(-1)?.choice === 'discarded'
  const line = preview?.line ?? (isOutOfTime ? 'You spent the last seconds thinking.' : history.at(-1)?.line)
  const isOver = ending !== null && !busy
  return (
    <main className={`game ${world.gauge < LOW_GAUGE ? 'is-choking' : ''}`} style={{ '--loss': 1 - world.gauge / 100 } as CSSProperties}>
      <Stage clip={preview ? futures[0] ?? null : present} photo={levelPhoto(level.id, world.place)} label={line ?? game.premise} isFuture={preview !== undefined} isDim={isWaiting || isComparing} />
      <Hud
        time={world.time} maxTime={MAX_TIME} gauge={{ label: game.gauge.toUpperCase(), value: world.gauge }} place={game.places[world.place]?.toUpperCase() ?? ''}
        next={preview ? { time: preview.after.time, gauge: preview.after.gauge } : null}
        marks={marksOf(game.futures, new Map(history.map(({ turn, worked }) => [turn, worked])))} turn={world.turn} maxTurns={MAX_TURNS}
      />
      {isWaiting && <Waiting title={phase === 'opening' ? 'Entering' : 'Looking ahead'} />}
      {isComparing && (
        <FutureCards
          cards={previews.map((seen) => ({
            number: seen.number, strategy: seen.strategy, action: seen.input, outcome: isThree ? null : seen.line,
            seconds: world.time - seen.after.time, gauge: world.gauge - seen.after.gauge, clip: futures.find(({ future }) => future === seen.number),
          }))}
          photo={levelNow(level.id, world.turn)} gaugeLabel={game.gauge.toUpperCase()} busy={busy} onPick={(number) => decide(number)}
        />
      )}
      {!isWaiting && (
        <section className="dock">
          {preview && <p className="future-label" role="status">FUTURE</p>}
          {!isComparing && line && <p className="line" aria-live="polite">{line}</p>}
          {preview && (
            <Decide
              seconds={world.time - preview.after.time} gauge={world.gauge - preview.after.gauge} gaugeLabel={game.gauge.toLowerCase()} thinkSeconds={THINK_SECONDS}
              busy={busy} onDo={() => decide(preview.number)} onChangeMind={() => decide(null)}
            />
          )}
          {isComparing && !isThree && <button type="button" className="secondary" onClick={() => decide(null)} disabled={busy}>CHANGE MY MIND <small>-{THINK_SECONDS}s</small></button>}
          {isWatching && <NotFilmed refused={refused} />}
          {!ending && !isWatching && <Propose moves={moves} onChange={setMoves} onSubmit={(event: FormEvent) => { event.preventDefault(); void see(filled(moves)) }} hints={game.hints} onHint={(hint) => see([hint])} busy={busy} input={input} three={game.three} onThree={showThree} />}
          {isOver && <button type="button" className="primary is-big" onClick={() => onEnd(level)} autoFocus>SEE YOUR REPORT</button>}
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      )}
    </main>
  )
}
