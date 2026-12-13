import type { LevelSummary } from '../level/service.ts'
import { MAX_TURNS, TURN_SECONDS } from '../level/types.ts'
import { topicOf } from './advice.ts'
import { FULL_GAUGE } from './model.ts'
import type { Report, ReportPart } from './model.ts'

type LevelGame = NonNullable<LevelSummary['game']>

const ALIVE = 40
const GAUGE = 20
const WORKED = 20
const SHORT_WAY = 20
const BAD_LOSS = 25
const MAX_TIME = MAX_TURNS * TURN_SECONDS

/** Adds up to 100, like the score of the fire. */
function partsOf({ history, ending, world, gauge, solution }: LevelGame): readonly ReportPart[] {
  const isWon = ending === 'won'
  const worked = history.filter((record) => record.worked).length
  return [
    { label: 'Got out', points: isWon ? ALIVE : 0, max: ALIVE },
    { label: `${gauge[0]?.toUpperCase() ?? ''}${gauge.slice(1).toLowerCase()} left`, points: Math.round((world.gauge / FULL_GAUGE) * GAUGE), max: GAUGE },
    { label: 'Moves that worked', points: history.length > 0 ? Math.round((worked / history.length) * WORKED) : 0, max: WORKED },
    { label: 'Short way', points: isWon && solution ? Math.min(SHORT_WAY, Math.round((solution.length / history.length) * SHORT_WAY)) : 0, max: SHORT_WAY },
  ]
}

export function levelReport(game: LevelGame, pictureOf: (turn: number) => string): Report {
  const { history, futures, ending, gauge, premise, solution } = game
  const parts = partsOf(game)
  const gaugeBefore = (turn: number): number => history.find((record) => record.turn === turn - 1)?.after.gauge ?? FULL_GAUGE
  const steps = history.map(({ turn, input, line, worked, after, isAuto }) => {
    const before = { time: futures.find((future) => future.turn === turn)?.at ?? MAX_TIME, gauge: gaugeBefore(turn) }
    const verdict = !worked ? 'bad' as const : before.gauge - after.gauge >= BAD_LOSS ? 'risky' as const : 'good' as const
    return { turn, input, line, verdict, place: after.place, before, after: { time: after.time, gauge: after.gauge }, isAuto: isAuto === true, topic: topicOf(input), picture: pictureOf(turn) }
  })
  const unlived = futures.filter(({ choice }) => choice !== 'taken').map(({ input, at, after, dangerous }) => {
    const turn = steps.find(({ before }) => before.time <= at)?.turn ?? history.length + 1
    return { input, from: { time: at, gauge: gaugeBefore(turn) }, after, isBad: dangerous }
  })
  return {
    isWon: ending === 'won', stamp: ending === 'won' ? 'YOU GOT OUT' : 'OUT OF TIME', score: parts.reduce((sum, { points }) => sum + points, 0), parts,
    gauge: gauge.toLowerCase() === 'oxygen' ? 'Air' : `${gauge[0]?.toUpperCase() ?? ''}${gauge.slice(1).toLowerCase()}`,
    maxTime: MAX_TIME, steps, unlived, best: solution ?? [], isSmoke: /smoke|fire|flame/i.test(premise),
  }
}
