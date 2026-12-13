import { useCallback, useState } from 'react'
import { finishGame, finishLevel, levelPhoto, startExample, startGame } from './api.ts'
import type { GameView, LevelSummary } from './api.ts'
import { Briefing, FIRE_BRIEFING } from './Briefing.tsx'
import { Create } from './Create.tsx'
import { Game } from './Game.tsx'
import { LevelGame } from './LevelGame.tsx'
import { FireReport, LevelReport } from './report/reports.tsx'
import { Skip } from './Skip.tsx'
import { Start } from './Start.tsx'

type Screen =
  | { readonly name: 'start' }
  | { readonly name: 'create' }
  /** isBriefed: the story has been told and the game goes on. */
  | { readonly name: 'level'; readonly level: LevelSummary; readonly isBriefed: boolean }
  | { readonly name: 'game'; readonly game: GameView; readonly isBriefed: boolean }
  | { readonly name: 'report'; readonly game: GameView }
  | { readonly name: 'level-report'; readonly level: LevelSummary }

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
  if (screen.name === 'report') return <FireReport game={screen.game} onAgain={begin(true)} onHome={home} />
  if (screen.name === 'level-report') return <LevelReport level={screen.level} onAgain={home} onHome={home} />
  const ready = () => setScreen({ ...screen, isBriefed: true })
  if (screen.name === 'level') {
    const { id, game } = screen.level
    const end = (level: LevelSummary) => setScreen({ name: 'level-report', level })
    return <>
      {!screen.isBriefed && game
        ? <Briefing lines={game.intro} goal={game.goal} photo={levelPhoto(id, game.world.place)} onDone={ready} />
        : <LevelGame key={id} first={screen.level} onEnd={end} />}
      <Skip onSkip={async () => end(await finishLevel(id))} />
    </>
  }
  const end = (game: GameView) => setScreen({ name: 'report', game })
  return <>
    {screen.isBriefed ? <Game key={screen.game.id} first={screen.game} onEnd={end} /> : <Briefing {...FIRE_BRIEFING} onDone={ready} />}
    <Skip onSkip={async () => end(await finishGame(screen.game.id))} />
  </>
}
