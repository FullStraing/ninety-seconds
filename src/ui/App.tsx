import { useCallback, useState } from 'react'
import { startExample, startGame } from './api.ts'
import type { GameView, LevelSummary } from './api.ts'
import { Create } from './Create.tsx'
import { Debrief } from './Debrief.tsx'
import { Game } from './Game.tsx'
import { LevelGame } from './LevelGame.tsx'
import { Start } from './Start.tsx'

type Screen = { readonly name: 'start' } | { readonly name: 'create' } | { readonly name: 'level'; readonly level: LevelSummary } | { readonly name: 'game'; readonly game: GameView } | { readonly name: 'debrief'; readonly game: GameView }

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

  async function example(name: string) {
    setError(null)
    try {
      setScreen({ name: 'level', level: await startExample(name) })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The level could not start.')
    }
  }

  const play = useCallback((level: LevelSummary) => setScreen({ name: 'level', level }), [])
  const create = () => setScreen({ name: 'create' })
  const home = () => setScreen({ name: 'start' })

  if (screen.name === 'create') return <Create onReady={play} onBack={home} />
  if (screen.name === 'level') return <LevelGame key={screen.level.id} first={screen.level} onNew={create} onHome={home} />
  if (screen.name === 'start') return <Start onStart={begin} onCreate={create} onExample={example} error={error} />
  if (screen.name === 'debrief') return <Debrief game={screen.game} onAgain={begin} />
  return <Game key={screen.game.id} first={screen.game} onEnd={(game) => setScreen({ name: 'debrief', game })} />
}
