import { hintsFrom } from '../engine/strategies.ts'
import { playTurn } from '../engine/state.ts'
import { preparedFor } from '../video/scenes.ts'
import type { GameView } from './api.ts'

/** The moves to press in the fire level. */
export function hintsOf({ world, history, futures }: GameView): readonly string[] {
  const done = history.map(({ action }) => action)
  const turnedDown = futures.filter(({ choice }) => choice === 'discarded').map(({ input }) => input)
  return hintsFrom(world, turnedDown, (action) => preparedFor(playTurn(world, action).clip, action, done) !== undefined)
}
