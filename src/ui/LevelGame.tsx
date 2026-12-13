import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { noteOn } from '../engine/strategies.ts'
import { DRAIN, MAX_TURNS, THINK_SECONDS, TURN_SECONDS } from '../level/types.ts'
import { doLevelFuture, dropLevelFuture, getLevelClip, getLevelFutureClip, levelNow, levelPhoto, loadPoster, seeLevelFuture, seeThreeLevel } from './api.ts'
import type { LevelClipView, LevelSummary } from './api.ts'
import { Gauge, LOW_OXYGEN } from './Hud.tsx'
import { useStopwatch } from './useStopwatch.ts'
import { Smoke, ThreeFutures, ThreeFuturesButton } from './ThreeFutures.tsx'
import { Compare, filled, NotFilmed, Propose } from './Futures.tsx'

interface Props {
  readonly first: LevelSummary
  readonly onNew: () => void
  readonly onHome: () => void
}
/** opening: the danger starts in the player's photo. propose, then reading and filming the future, then decide. */
type Phase = 'opening' | 'propose' | 'reading' | 'filming' | 'decide' | 'deciding'
type Game = NonNullable<LevelSummary['game']>
type Seen = Game['previews'][number]

const waitFor = async (clip: Promise<LevelClipView>): Promise<LevelClipView> => {
  const shot = await clip
  if (shot.poster) await loadPoster(shot.poster)
  return shot
}

/** Turns played and futures turned down, in the order they happened. */
function LevelLog({ game }: { readonly game: Game }) {
  const turns = new Map(game.history.map((record) => [record.turn, record]))
  return (
    <aside className="log" aria-label="Incident log">
      <h2>{game.title.toUpperCase()}</h2>
      <ol>
        <li><time>T-{MAX_TURNS * TURN_SECONDS}</time><p>{game.premise}</p></li>
        {game.futures.map(({ number, at, input, choice, turn }) => {
          const record = turn === null ? undefined : turns.get(turn)
          if (choice !== 'taken' || !record) {
            return <li key={`future-${number}`} className="is-discarded"><time>T-{String(at).padStart(2, '0')}</time><p>{choice === 'unlived' ? `Future not lived: ${input.toLowerCase()}.` : `You saw the future: ${input}. You changed your mind.`}</p></li>
          }
          return <li key={`turn-${record.turn}`} className={record.worked ? 'is-success' : 'is-blocked'}><time>T-{String(record.after.time).padStart(2, '0')}</time><p><q>{input}</q>{record.line}</p></li>
        })}
      </ol>
    </aside>
  )
}

/** A level made from photos. Every action is filmed as a future from the player's own place before the player decides. */
export function LevelGame({ first, onNew, onHome }: Props) {
  const [level, setLevel] = useState(first)
  const [phase, setPhase] = useState<Phase>('opening')
  const [present, setPresent] = useState<LevelClipView | null>(null)
  /** One clip per future the player is comparing. */
  const [futures, setFutures] = useState<readonly LevelClipView[]>([])
  /** The three futures, in the order their films are ready. */
  const [three, setThree] = useState<readonly (LevelClipView & { readonly number: number })[]>([])
  const [change, setChange] = useState(`-${DRAIN}% every move`)
  const [moves, setMoves] = useState<readonly string[]>([''])
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const filming = phase === 'opening' || phase === 'reading' || phase === 'filming'
  const busy = filming || phase === 'deciding'
  const choosing = level.game?.three === 'choosing'
  const waited = useStopwatch(filming || (choosing && three.length < (level.game?.previews.length ?? 0)))
  const asked = filled(moves)

  useEffect(() => {
    let current = true
    waitFor(getLevelClip(first.id, 0))
      .then((shot) => { if (current && shot.url) setPresent(shot) })
      .catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'The opening clip is missing.') })
      .finally(() => { if (current) setPhase('propose') })
    return () => { current = false }
  }, [first.id])
  useEffect(() => {
    if (phase !== 'propose') return
    input.current?.focus()
    input.current?.select()
  }, [phase])

  async function see(event: FormEvent) {
    event.preventDefault()
    if (asked.length === 0 || phase !== 'propose') return
    setError(null)
    setPhase('reading')
    try {
      const next = await seeLevelFuture(level.id, asked)
      const seen = next.game?.previews ?? []
      if (seen.length === 0) throw new Error('No future came back. Try again.')
      setPhase('filming')
      // All futures are filmed at the same time from the same frame, and appear together.
      setFutures(await Promise.all(seen.map(({ number }) => waitFor(getLevelFutureClip(next.id, number)))))
      setLevel(next)
      setPhase('decide')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('propose')
    }
  }

  /** SHOW ME THREE FUTURES. The cards appear at once, and each film when it is ready. */
  async function showThree() {
    if (phase !== 'propose' || level.game?.three !== 'ready') return
    setError(null)
    setPhase('reading')
    try {
      const next = await seeThreeLevel(level.id)
      setLevel(next)
      setPhase('decide')
      await Promise.all((next.game?.previews ?? []).map(async ({ number }) => {
        const shot = await waitFor(getLevelFutureClip(next.id, number)).catch(() => ({ url: null, poster: null }))
        setThree((old) => [...old, { ...shot, number }])
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('propose')
    }
  }

  /** DO IT on the future with this number, or CHANGE MY MIND on all of them with null. */
  async function decide(take: number | null) {
    const before = level.game?.world
    if (phase !== 'decide' || !before) return
    const chosen = choosing ? three.find(({ number }) => number === take) : futures[level.game?.previews.findIndex(({ number }) => number === take) ?? -1]
    setError(null)
    setPhase('deciding')
    try {
      const next = await (take === null ? dropLevelFuture(level.id) : doLevelFuture(level.id, take))
      const after = next.game?.world ?? before
      // DO IT keeps the same clip: the future becomes the present without filming again.
      if (chosen?.url) setPresent(chosen)
      setFutures([])
      setChange(take !== null ? `-${before.time - after.time}s · -${before.gauge - after.gauge}%` : `-${before.time - after.time}s thinking`)
      setLevel(next)
      setMoves([''])
      setPhase('propose')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('decide')
    }
  }

  const { game } = level
  if (!game) return null
  const { world, history, ending, previews, refused } = game
  const credit = game.recorded ? 'FILMED BY FASTPAN2 FROM PHOTOS' : 'FILMED LIVE FROM YOUR PHOTOS'
  const last = history.at(-1)
  const preview: Seen | undefined = previews[0]
  const watching = !choosing && preview !== undefined && phase !== 'reading' && phase !== 'filming'
  const comparing = watching && previews.length > 1
  const future = futures[0]
  const shown = watching && future?.url ? future : present
  const outOfTime = ending !== null && game.futures.at(-1)?.choice === 'discarded'
  const line = outOfTime ? 'You spent the last seconds thinking. Time is up.' : watching ? `If you do it: ${preview.line}` : last?.line ?? game.premise
  const costLine = (seen: Seen) => `Doing it costs ${world.time - seen.after.time}s and ${world.gauge - seen.after.gauge}% ${game.gauge.toUpperCase()}.`
  const lived = game.futures.find(({ strategy, choice }) => strategy && choice === 'taken')
  const livedAt = history.findIndex(({ turn }) => turn === lived?.turn)
  const livedNote = lived?.strategy && noteOn({
    strategy: lived.strategy, hurt: lived.dangerous, survived: ending === 'won', gauge: game.gauge.toLowerCase(),
    cost: (history[livedAt - 1]?.after.gauge ?? 100) - (history[livedAt]?.after.gauge ?? 100),
  })
  const over = ending !== null && !busy
  return (
    <main className={`game ${world.gauge < LOW_OXYGEN ? 'is-choking' : ''}`}>
      <header className="hud">
        <Gauge label="TIME" value={world.time} max={MAX_TURNS * TURN_SECONDS} unit="s" />
        <Gauge label={game.gauge.toUpperCase()} value={world.gauge} max={100} unit="%" change={change} />
        <div className="gauge place"><span className="label">LOCATION</span><strong>{game.places[world.place]?.toUpperCase()}</strong></div>
      </header>
      {choosing && <section className="stage is-comparing">
        <ThreeFutures
          cards={previews.map((seen) => ({
            number: seen.number, strategy: seen.strategy ?? 'fast', action: seen.input, outcome: seen.line, seen: seen.seen, clip: three.find(({ number }) => number === seen.number),
            cost: `${world.time - seen.after.time}s · ${world.gauge - seen.after.gauge}% ${game.gauge.toUpperCase()}`,
          }))}
          photo={levelNow(level.id, world.turn)} waited={waited} busy={busy} onLive={(number) => decide(number)} recorded={game.recorded} source={game.recorded ? "Filmed by FastPAN2 from one photo of this place." : "Filmed live by FastPAN2 from this photo."}
        />
        {error && <p className="error" role="alert">{error}</p>}
      </section>}
      {!choosing && <section className={`stage ${comparing ? 'is-comparing' : ''}`}>
        {!comparing && <figure className={`plate ${busy ? 'is-waiting' : ''} ${watching ? 'is-future' : ''}`}>
          {!shown?.url && <Smoke photo={levelPhoto(level.id, world.place)} />}
          {shown?.url && <video key={shown.url} src={shown.url} poster={shown.poster ?? undefined} autoPlay muted playsInline aria-label={line} />}
          {watching && <p className="future-label" role="status">FUTURE PREVIEW — THIS HAS NOT HAPPENED YET</p>}
          {filming && (
            <div className="waiting" role="status">
              <b>{phase === 'opening' ? 'FASTPAN2 IS BRINGING YOUR PHOTO TO LIFE' : phase === 'reading' ? 'DECIDING WHAT WOULD HAPPEN' : asked.length > 1 ? `FASTPAN2 IS FILMING ${asked.length} FUTURES` : game.recorded ? 'LOOKING INTO THE FUTURE' : 'FASTPAN2 IS FILMING THE FUTURE'}</b>
              <span>{waited}s</span>
              {phase !== 'opening' && asked.map((text, index) => <q key={index}>{text}</q>)}
            </div>
          )}
          <figcaption>
            <span>{watching ? (future?.url ? `FUTURE ${preview.number} · ${credit}` : 'FASTPAN2 COULD NOT FILM THIS FUTURE') : credit}</span>
            <span>DECISION {Math.min(world.turn + (ending ? 0 : 1), MAX_TURNS)} OF {MAX_TURNS}</span>
          </figcaption>
        </figure>}
        {comparing && (
          <Compare
            options={previews.map((seen, index) => {
              const clip = futures[index]
              return {
                number: seen.number, url: clip?.url ?? null, poster: clip?.poster ?? null, tone: seen.worked ? 'is-success' : 'is-blocked', cost: costLine(seen),
                caption: clip?.url ? `FUTURE ${seen.number} · ${credit}` : 'FASTPAN2 COULD NOT FILM THIS FUTURE', line: `If you do it: ${seen.line}`,
              }
            })}
            time={<><b>{world.time}s LEFT.</b> DECISION {Math.min(world.turn + 1, MAX_TURNS)} OF {MAX_TURNS}. Changing your mind about all of them costs {THINK_SECONDS}s.</>}
            busy={busy} onDo={(number) => decide(number)} onChangeMind={() => decide(null)}
          />
        )}
        {!comparing && <p className={`outcome ${watching ? (preview.worked ? 'is-success' : 'is-blocked') : ''}`} aria-live="polite">{line}</p>}
        {!ending && watching && !comparing && (
          <div className="decide">
            <p className="decide-time">
              <b>{world.time}s LEFT.</b> {costLine(preview)} Changing your mind costs {THINK_SECONDS}s.
            </p>
            <button type="button" className="primary" onClick={() => decide(preview.number)} disabled={busy} autoFocus>DO IT</button>
            <button type="button" className="secondary" onClick={() => decide(null)} disabled={busy}>CHANGE MY MIND</button>
          </div>
        )}
        {!ending && watching && <NotFilmed refused={refused} />}
        {!ending && !watching && <ThreeFuturesButton state={game.three} disabled={busy} onShow={showThree} />}
        {!ending && !watching && (
          <Propose label={`${game.goal.toUpperCase()}. PROPOSE AN ACTION AND SEE ITS FUTURE FIRST.`} moves={moves} onChange={setMoves} onSubmit={see} busy={busy} input={input} />
        )}
        {over && (
          <div className="level-end">
            <h2 className={`stamp ${ending === 'won' ? 'is-good' : 'is-fatal'}`}>{ending === 'won' ? 'YOU MADE IT' : 'OUT OF TIME'}</h2>
            <p className="futures-stat">Futures checked: {game.futures.length}. Disasters avoided: {game.futures.filter(({ choice, dangerous }) => choice === 'discarded' && dangerous).length}.</p>
            {lived && <p className="three-note"><b>Futures seen: {game.futures.filter(({ strategy }) => strategy).length}. Future lived: {lived.input.toLowerCase()}.</b> {livedNote}</p>}
            {game.solution && <><h2>ONE WAY THAT WORKS</h2><ol>{game.solution.map((step) => <li key={step}>{step}</li>)}</ol></>}
            <div className="create-actions"><button type="button" className="primary" onClick={onNew}>NEW LEVEL</button><button type="button" className="secondary" onClick={onHome}>HOME</button></div>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>}
      <LevelLog game={game} />
    </main>
  )
}
