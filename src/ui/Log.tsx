import type { GameView } from './api.ts'

/** Turns played and futures turned down, in the order they happened. */
export function Log({ game }: { readonly game: GameView }) {
  const turns = new Map(game.history.map((record) => [record.turn, record]))
  return (
    <aside className="log" aria-label="Incident log">
      <h2>INCIDENT LOG</h2>
      <ol>
        <li><time>T-90</time><p>You wake up to smoke. The kitchen next to the front door is on fire.</p></li>
        {game.futures.map(({ number, at, input, choice, turn }) => {
          const record = turn === null ? undefined : turns.get(turn)
          if (choice !== 'taken' || !record) {
            return (
              <li key={`future-${number}`} className="is-discarded">
                <time>T-{String(at).padStart(2, '0')}</time>
                <p>{choice === 'unlived' ? `Future not lived: ${input.toLowerCase()}.` : `You saw the future: ${input}. You changed your mind.`}</p>
              </li>
            )
          }
          const { outcome, line, complication, after } = record
          return (
            <li key={`turn-${record.turn}`} className={`is-${outcome}`}>
              <time>T-{String(after.time_left_sec).padStart(2, '0')}</time>
              <p><q>{input}</q>{line}{complication && <em>{complication}</em>}</p>
            </li>
          )
        })}
      </ol>
    </aside>
  )
}
