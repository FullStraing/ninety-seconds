import { useCallback, useState } from 'react'
import { levelPhoto, startExample, startGame } from './api.ts'
import type { GameView, LevelSummary } from './api.ts'
import { Briefing, FIRE_BRIEFING } from './Briefing.tsx'
import { Create } from './Create.tsx'
import { Debrief } from './Debrief.tsx'
import { Game } from './Game.tsx'
import { LevelGame } from './LevelGame.tsx'
import { Start } from './Start.tsx'

type Screen =
  | { readonly name: 'start' }
  | { readonly name: 'create' }
  /** isBriefed: the story has been told and the game goes on. */
  | { readonly name: 'level'; readonly level: LevelSummary; readonly isBriefed: boolean }
  | { readonly name: 'game'; readonly game: GameView; readonly isBriefed: boolean }
  | { readonly name: 'debrief'; readonly game: GameView }

const messageOf = (cause: unknown, fallback: string): string => (cause instanceof Error ? cause.message : fallback)

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'start' })
  const [error, setError] = useState<string | null>(null)

  const begin = (isBriefed: boolean) => async () => {
    setError(null)
    try {
      setScreen({ name: 'game', game: await startGame(), isBriefed })
    } catch (cause) {
      setError(messageOf(cause, 'The game could not start.'))
      setScreen({ name: 'start' })
    }
  }
  const play = useCallback((level: LevelSummary) => setScreen({ name: 'level', level, isBriefed: false }), [])
  async function example(name: string) {
    setError(null)
    try {
      play(await startExample(name))
    } catch (cause) {
      setError(messageOf(cause, 'The level could not start.'))
    }
  }
  const create = () => setScreen({ name: 'create' })
  const home = () => setScreen({ name: 'start' })

  if (screen.name === 'create') return <Create onReady={play} onBack={home} />
  if (screen.name === 'start') return <Start onStart={begin(false)} onCreate={create} onExample={example} error={error} />
  if (screen.name === 'debrief') return <Debrief game={screen.game} onAgain={begin(true)} onHome={home} />
  const ready = () => setScreen({ ...screen, isBriefed: true })
  if (screen.name === 'level') {
    const { id, game } = screen.level
    if (!screen.isBriefed && game) return <Briefing lines={game.intro} goal={game.goal} photo={levelPhoto(id, game.world.place)} onDone={ready} />
    return <LevelGame key={id} first={screen.level} onNew={create} onHome={home} />
  }
  if (!screen.isBriefed) return <Briefing {...FIRE_BRIEFING} onDone={ready} />
  return <Game key={screen.game.id} first={screen.game} onEnd={(game) => setScreen({ name: 'debrief', game })} />
}
