import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { DRAIN, MAX_TURNS, THINK_SECONDS, TURN_SECONDS } from '../level/types.ts'
import { doLevelFuture, dropLevelFuture, getLevelClip, getLevelFutureClip, loadPoster, seeLevelFuture } from './api.ts'
import type { LevelClipView, LevelSummary } from './api.ts'
import { Gauge, LOW_OXYGEN } from './Hud.tsx'
import { useStopwatch } from './useStopwatch.ts'

interface Props {
  readonly first: LevelSummary
  readonly onNew: () => void
  readonly onHome: () => void
}
/** opening: the danger starts in the player's photo. propose, then reading and filming the future, then decide. */
type Phase = 'opening' | 'propose' | 'reading' | 'filming' | 'decide' | 'deciding'
type Game = NonNullable<LevelSummary['game']>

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
          if (choice === 'discarded' || !record) {
            return <li key={`future-${number}`} className="is-discarded"><time>T-{String(at).padStart(2, '0')}</time><p>You saw the future: {input}. You changed your mind.</p></li>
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
  const [future, setFuture] = useState<LevelClipView | null>(null)
  const [change, setChange] = useState(`-${DRAIN}% every move`)
  const [move, setMove] = useState('')
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const filming = phase === 'opening' || phase === 'reading' || phase === 'filming'
  const busy = filming || phase === 'deciding'
  const waited = useStopwatch(filming)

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
    const text = move.trim()
    if (!text || phase !== 'propose') return
    setError(null)
    setPhase('reading')
    try {
      const next = await seeLevelFuture(level.id, text)
      const seen = next.game?.preview
      if (!seen) throw new Error('No future came back. Try again.')
      setPhase('filming')
      setFuture(await waitFor(getLevelFutureClip(next.id, seen.number)))
      setLevel(next)
      setPhase('decide')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('propose')
    }
  }

  async function decide(take: boolean) {
    const before = level.game?.world
    if (phase !== 'decide' || !before) return
    setError(null)
    setPhase('deciding')
    try {
      const next = await (take ? doLevelFuture(level.id) : dropLevelFuture(level.id))
      const after = next.game?.world ?? before
      // DO IT keeps the same clip: the future becomes the present without filming again.
      if (take && future?.url) setPresent(future)
      setFuture(null)
      setChange(take ? `-${before.time - after.time}s · -${before.gauge - after.gauge}%` : `-${before.time - after.time}s thinking`)
      setLevel(next)
      setMove('')
      setPhase('propose')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
      setPhase('decide')
    }
  }

  const { game } = level
  if (!game) return null
  const { world, history, ending, preview } = game
  const last = history.at(-1)
  const watching = preview !== null && phase !== 'reading' && phase !== 'filming'
  const shown = watching && future?.url ? future : present
  const outOfTime = ending !== null && game.futures.at(-1)?.choice === 'discarded'
  const line = outOfTime ? 'You spent the last seconds thinking. Time is up.' : watching ? `If you do it: ${preview.line}` : last?.line ?? game.premise
  const over = ending !== null && !busy
  return (
    <main className={`game ${world.gauge < LOW_OXYGEN ? 'is-choking' : ''}`}>
      <header className="hud">
        <Gauge label="TIME" value={world.time} max={MAX_TURNS * TURN_SECONDS} unit="s" />
        <Gauge label={game.gauge.toUpperCase()} value={world.gauge} max={100} unit="%" change={change} />
        <div className="gauge place"><span className="label">LOCATION</span><strong>{game.places[world.place]?.toUpperCase()}</strong></div>
      </header>
      <section className="stage">
        <figure className={`plate ${busy ? 'is-waiting' : ''} ${watching ? 'is-future' : ''}`}>
          <video key={shown?.url ?? 'none'} src={shown?.url ?? undefined} poster={shown?.poster ?? undefined} autoPlay muted playsInline aria-label={line} />
          {watching && <p className="future-label" role="status">FUTURE PREVIEW — THIS HAS NOT HAPPENED YET</p>}
          {filming && (
            <div className="waiting" role="status">
              <b>{phase === 'opening' ? 'FASTPAN2 IS BRINGING YOUR PHOTO TO LIFE' : phase === 'reading' ? 'DECIDING WHAT WOULD HAPPEN' : 'FASTPAN2 IS FILMING THE FUTURE'}</b>
              <span>{waited}s</span>
              {phase !== 'opening' && <q>{move}</q>}
            </div>
          )}
          <figcaption>
            <span>{watching ? (future?.url ? `FUTURE ${preview.number} · FILMED LIVE FROM YOUR PHOTOS` : 'FASTPAN2 COULD NOT FILM THIS FUTURE') : 'FILMED LIVE FROM YOUR PHOTOS'}</span>
            <span>DECISION {Math.min(world.turn + (ending ? 0 : 1), MAX_TURNS)} OF {MAX_TURNS}</span>
          </figcaption>
        </figure>
        <p className={`outcome ${watching ? (preview.worked ? 'is-success' : 'is-blocked') : ''}`} aria-live="polite">{line}</p>
        {!ending && watching && (
          <div className="decide">
            <p className="decide-time">
              <b>{world.time}s LEFT.</b> Doing it costs {world.time - preview.after.time}s and {world.gauge - preview.after.gauge}% {game.gauge.toUpperCase()}. Changing your mind costs {THINK_SECONDS}s.
            </p>
            <button type="button" className="primary" onClick={() => decide(true)} disabled={busy} autoFocus>DO IT</button>
            <button type="button" className="secondary" onClick={() => decide(false)} disabled={busy}>CHANGE MY MIND</button>
          </div>
        )}
        {!ending && !watching && (
          <form onSubmit={see}>
            <label htmlFor="move">{game.goal.toUpperCase()}. PROPOSE AN ACTION AND SEE ITS FUTURE FIRST.</label>
            <input id="move" ref={input} value={move} onChange={(event) => setMove(event.target.value)} maxLength={200} disabled={busy} autoComplete="off" placeholder="What do you want to do?" />
            <button type="submit" className="primary" disabled={busy || !move.trim()}>SEE THE FUTURE</button>
          </form>
        )}
        {over && (
          <div className="level-end">
            <h2 className={`stamp ${ending === 'won' ? 'is-good' : 'is-fatal'}`}>{ending === 'won' ? 'YOU MADE IT' : 'OUT OF TIME'}</h2>
            <p className="futures-stat">Futures checked: {game.futures.length}. Disasters avoided: {game.futures.filter(({ choice, dangerous }) => choice === 'discarded' && dangerous).length}.</p>
            {game.solution && <><h2>ONE WAY THAT WORKS</h2><ol>{game.solution.map((step) => <li key={step}>{step}</li>)}</ol></>}
            <div className="create-actions"><button type="button" className="primary" onClick={onNew}>NEW LEVEL</button><button type="button" className="secondary" onClick={onHome}>HOME</button></div>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <LevelLog game={game} />
    </main>
  )
}
