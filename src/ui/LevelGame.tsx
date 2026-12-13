import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { DRAIN, MAX_TURNS, TURN_SECONDS } from '../level/types.ts'
import { getLevelClip, loadPoster, sendLevelMove } from './api.ts'
import type { LevelClipView, LevelSummary } from './api.ts'
import { Gauge, LOW_OXYGEN } from './Hud.tsx'
import { useStopwatch } from './useStopwatch.ts'

interface Props {
  readonly first: LevelSummary
  readonly onNew: () => void
  readonly onHome: () => void
}
type Phase = 'ready' | 'reading' | 'filming'

/** A level made from photos. Claude's decision shows at once, and the clip follows when it is filmed. */
export function LevelGame({ first, onNew, onHome }: Props) {
  const [level, setLevel] = useState(first)
  const [phase, setPhase] = useState<Phase>('filming')
  const [clip, setClip] = useState<LevelClipView | null>(null)
  const [move, setMove] = useState('')
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const busy = phase !== 'ready'
  const waited = useStopwatch(busy)

  async function show(id: string, turn: number) {
    const shot = await getLevelClip(id, turn)
    if (shot.poster) await loadPoster(shot.poster)
    setClip((old) => (shot.url ? shot : old))
  }
  useEffect(() => {
    let current = true
    show(first.id, 0)
      .catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'The opening clip is missing.') })
      .finally(() => { if (current) setPhase('ready') })
    return () => { current = false }
  }, [first.id])
  useEffect(() => {
    if (busy) return
    input.current?.focus()
    input.current?.select()
  }, [busy])

  async function act(event: FormEvent) {
    event.preventDefault()
    const text = move.trim()
    if (!text || busy) return
    setError(null)
    setPhase('reading')
    try {
      const next = await sendLevelMove(level.id, text)
      setLevel(next)
      setMove('')
      setPhase('filming')
      await show(next.id, next.game?.world.turn ?? 0)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.')
    } finally {
      setPhase('ready')
    }
  }

  const { game } = level
  if (!game) return null
  const { world, history, ending } = game
  const last = history.at(-1)
  const before = history.at(-2)?.after.gauge ?? 100
  const line = last?.line ?? game.premise
  const over = ending !== null && !busy
  return (
    <main className={`game ${world.gauge < LOW_OXYGEN ? 'is-choking' : ''}`}>
      <header className="hud">
        <Gauge label="TIME" value={world.time} max={MAX_TURNS * TURN_SECONDS} unit="s" />
        <Gauge label={game.gauge.toUpperCase()} value={world.gauge} max={100} unit="%" change={last ? `-${TURN_SECONDS}s · -${before - world.gauge}%` : `-${DRAIN}% every move`} />
        <div className="gauge place"><span className="label">LOCATION</span><strong>{game.places[world.place]?.toUpperCase()}</strong></div>
      </header>
      <section className="stage">
        <figure className={`plate ${busy ? 'is-waiting' : ''}`}>
          <video key={clip?.url ?? 'none'} src={clip?.url ?? undefined} poster={clip?.poster ?? undefined} autoPlay muted playsInline aria-label={line} />
          {busy && (
            <div className="waiting" role="status">
              <b>{phase === 'reading' ? 'DECIDING WHAT HAPPENS' : line}</b>
              <span>{phase === 'reading' ? '' : 'FASTPAN2 IS FILMING IT '}{waited}s</span>
              {phase === 'reading' && <q>{move}</q>}
            </div>
          )}
          <figcaption><span>FILMED LIVE FROM YOUR PHOTOS</span><span>DECISION {Math.min(world.turn + (ending ? 0 : 1), MAX_TURNS)} OF {MAX_TURNS}</span></figcaption>
        </figure>
        <p className="outcome" aria-live="polite">{line}</p>
        {!over && !ending && (
          <form onSubmit={act}>
            <label htmlFor="move">{game.goal.toUpperCase()}</label>
            <input id="move" ref={input} value={move} onChange={(event) => setMove(event.target.value)} maxLength={200} disabled={busy} autoComplete="off" placeholder="Type anything" />
            <button type="submit" className="primary" disabled={busy || !move.trim()}>ACT</button>
          </form>
        )}
        {over && (
          <div className="level-end">
            <h2 className={`stamp ${ending === 'won' ? 'is-good' : 'is-fatal'}`}>{ending === 'won' ? 'YOU MADE IT' : 'OUT OF TIME'}</h2>
            {game.solution && <><h2>ONE WAY THAT WORKS</h2><ol>{game.solution.map((step) => <li key={step}>{step}</li>)}</ol></>}
            <div className="create-actions"><button type="button" className="primary" onClick={onNew}>NEW LEVEL</button><button type="button" className="secondary" onClick={onHome}>HOME</button></div>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <aside className="log" aria-label="Incident log">
        <h2>{game.title.toUpperCase()}</h2>
        <ol>
          <li><time>T-90</time><p>{game.premise}</p></li>
          {history.map(({ turn, input: text, line: told, worked, after }) => (
            <li key={turn} className={worked ? 'is-success' : 'is-blocked'}><time>T-{String(after.time).padStart(2, '0')}</time><p><q>{text}</q>{told}</p></li>
          ))}
        </ol>
      </aside>
    </main>
  )
}
