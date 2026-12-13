import { fireReport } from '../../report/fire.ts'
import { levelReport } from '../../report/level.ts'
import { gameStill, levelPhoto, levelStill } from '../api.ts'
import type { GameView, LevelSummary } from '../api.ts'
import { FirePlan } from './FirePlan.tsx'
import { PlaceRoute } from './PlaceRoute.tsx'
import { ReportPage } from './ReportPage.tsx'

interface Next {
  readonly onAgain: () => void
  readonly onHome: () => void
}

export function FireReport({ game, ...next }: Next & { readonly game: GameView }) {
  const report = fireReport(game, (record) => gameStill(game, record))
  return <ReportPage report={report} plan={<FirePlan steps={report.steps} />} {...next} />
}

export function LevelReport({ level, ...next }: Next & { readonly level: LevelSummary }) {
  const { id, game } = level
  if (!game) return null
  const report = levelReport(game, (turn) => levelStill(id, turn))
  const start = Object.keys(game.places)[0] ?? ''
  return <ReportPage report={report} plan={<PlaceRoute steps={report.steps} start={start} places={game.places} photoOf={(place) => levelPhoto(id, place)} />} {...next} />
}
