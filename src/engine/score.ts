import type { Action, Ending, Outcome, TurnRecord } from './types.ts'

export interface ScorePart {
  readonly label: string
  readonly points: number
  readonly max: number
}
export interface Score {
  readonly score: number
  readonly score_parts: readonly ScorePart[]
}

const SURVIVED = 40
const CALLED = 15
const CALL_DELAY = 3
const SMOKE_KEPT_OUT = 10
const WINDOW = 10
const OXYGEN = 15
const CAREFUL = 10
const RISK = 5
/** Moves toward the fire, and turns that changed nothing. */
const RISKY: readonly Action[] = ['go_front_door', 'use_elevator', 'go_kitchen', 'shout_help', 'wait', 'other']

/** A future the instructor would warn about: a risky move that did not work, or one that ends the game badly. */
export const isDangerous = (action: Action, outcome: Outcome, ending: Ending | null = null): boolean =>
  (outcome !== 'success' && RISKY.includes(action)) || Boolean(ending?.startsWith('failed'))

/** Adds up to 100. Every part depends on what the player did, so two different games rarely score the same. */
export function scoreOf(history: readonly TurnRecord[], ending: Ending): Score {
  const last = history.at(-1)?.after
  const callTurn = history.find(({ after }) => after.flags.called_rescue)?.turn
  const risks = history.filter(({ action, outcome }) => isDangerous(action, outcome)).length
  const score_parts = [
    { label: 'Got out alive', points: ending.startsWith('failed') ? 0 : SURVIVED, max: SURVIVED },
    { label: 'Called for help early', points: callTurn ? CALLED - (callTurn - 1) * CALL_DELAY : 0, max: CALLED },
    { label: 'Kept the smoke out', points: last?.flags.wet_towel || last?.flags.door_sealed ? SMOKE_KEPT_OUT : 0, max: SMOKE_KEPT_OUT },
    { label: 'Used the window', points: last?.flags.window_open || last?.flags.signaled ? WINDOW : 0, max: WINDOW },
    { label: 'Oxygen left', points: Math.round(((last?.oxygen ?? 0) / 100) * OXYGEN), max: OXYGEN },
    { label: 'Avoided risky moves', points: Math.max(0, CAREFUL - risks * RISK), max: CAREFUL },
  ]
  return { score: score_parts.reduce((sum, { points }) => sum + points, 0), score_parts }
}
