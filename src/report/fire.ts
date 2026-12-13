import { isDangerous, scoreOf } from '../engine/score.ts'
import { playTurn, START, withoutTurn } from '../engine/state.ts'
import { ACTIONS } from '../engine/types.ts'
import type { Action, Ending, FutureRecord, TurnRecord, World } from '../engine/types.ts'
import type { AdviceId } from './advice.ts'
import type { Report } from './model.ts'

interface FireGame {
  readonly history: readonly TurnRecord[]
  readonly futures: readonly FutureRecord[]
  readonly ending: Ending | null
}

const MAX_TIME = 90
const STAMPS: Record<Ending, string> = { escaped_window: 'YOU GOT OUT', rescued: 'RESCUED', failed_smoke: 'LOST IN THE SMOKE', failed_fire: 'LOST IN THE FIRE' }
const TOPICS: Partial<Record<Action, AdviceId>> = {
  go_front_door: 'hot_door', use_elevator: 'lift', go_kitchen: 'stay_out', wet_towel: 'seal', seal_door: 'seal',
  call_rescue: 'call', crawl_low: 'low', signal_window: 'signal', shout_help: 'signal', go_window: 'two_ways', wait: 'call',
}
const SHORT: Partial<Record<Action, string>> = {
  seal_door: 'Seal the door', call_rescue: 'Call 911', signal_window: 'Signal at the window', break_window: 'Smash the window', go_window: 'Get to the balcony', go_bathroom: 'Go to the bathroom', wet_towel: 'Wet a towel',
}

interface Way {
  readonly world: World
  readonly path: readonly Action[]
}
/** The fewest moves that end alive, and of those the one with the most air left. */
export function bestWay(): readonly Action[] {
  const search = (front: readonly Way[]): readonly Action[] => {
    const next = front.flatMap(({ world, path }) => ACTIONS.filter((action) => withoutTurn(world, action) === null).map((action) => {
      const { world: after, ending } = playTurn(world, action)
      return { world: after, path: [...path, action], ending }
    }))
    // Running out of turns and being found is luck, not a way out.
    const out = next.filter(({ ending, world }) => ending !== null && !ending.startsWith('failed') && world.time_left_sec > 0)
    if (out.length > 0) return out.reduce((best, way) => (way.world.oxygen > best.world.oxygen ? way : best)).path
    const open = next.filter(({ ending }) => ending === null)
    return open.length > 0 ? search(open) : []
  }
  return search([{ world: START, path: [] }])
}

export function fireReport({ history, futures, ending }: FireGame, pictureOf: (record: TurnRecord) => string): Report {
  const { score, score_parts } = scoreOf(history, ending ?? 'failed_smoke')
  const isWon = ending !== null && !ending.startsWith('failed')
  const gaugeBefore = (turn: number): number => history.find((record) => record.turn === turn - 1)?.after.oxygen ?? START.oxygen
  const steps = history.map((record) => {
    const { turn, input, line, action, outcome, after } = record
    const taken = futures.find((future) => future.turn === turn)
    const previous = history.find((other) => other.turn === turn - 1)?.after ?? START
    return {
      turn, input, line, place: after.location, isAuto: record.isAuto === true, topic: TOPICS[action] ?? null, picture: pictureOf(record),
      verdict: isDangerous(action, outcome) ? 'bad' as const : outcome === 'success' ? 'good' as const : 'risky' as const,
      before: { time: taken?.at ?? previous.time_left_sec, gauge: previous.oxygen }, after: { time: after.time_left_sec, gauge: after.oxygen },
    }
  })
  const unlived = futures.filter(({ choice }) => choice !== 'taken').map(({ input, at, after, dangerous }) => {
    // Futures are counted in order, so the next one taken tells which turn this one belonged to.
    const turn = steps.find(({ before }) => before.time <= at)?.turn ?? history.length + 1
    return { input, from: { time: at, gauge: gaugeBefore(turn) }, after, isBad: dangerous }
  })
  return {
    isWon, stamp: ending ? STAMPS[ending] : '', score, parts: score_parts, gauge: 'Air', maxTime: MAX_TIME, steps, unlived,
    best: bestWay().map((action) => SHORT[action] ?? action.replaceAll('_', ' ')), isSmoke: true,
  }
}
