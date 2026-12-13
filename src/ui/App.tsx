import { useState } from 'react'
import { startGame } from './api.ts'
import type { GameView } from './api.ts'
import { Debrief } from './Debrief.tsx'
import { Game } from './Game.tsx'
import { Start } from './Start.tsx'

type Screen = { readonly name: 'start' } | { readonly name: 'game' | 'debrief'; readonly game: GameView }

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'start' })
  const [error, setError] = useState<string | null>(null)

  async function begin() {
    setError(null)
    try {
      setScreen({ name: 'game', game: await startGame() })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The game could not start.')
      setScreen({ name: 'start' })
    }
  }

  if (screen.name === 'start') return <Start onStart={begin} error={error} />
  if (screen.name === 'debrief') return <Debrief game={screen.game} onAgain={begin} />
  return <Game key={screen.game.id} first={screen.game} onEnd={(game) => setScreen({ name: 'debrief', game })} />
}
