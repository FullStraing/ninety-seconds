import type { ClipKey } from '../engine/types.ts'
import { cleanAction as clean, writeCaption } from './caption.ts'
import type { Step } from './caption.ts'
import { BEATS, exitFrom, ROOM_TEXT, WAYS } from './scenes.ts'
import type { Room, Spot } from './scenes.ts'

/** Goes into every prompt word for word. The camera has no memory, so each clip is told the rules again. */
export const WORLD_RULES =
  'Fixed rules, true in every frame: one person only, the same person in the same clothes. Real physics and normal human movement. The room, the furniture and the fire stay where they are unless the person moves or breaks something, and nothing appears out of nowhere. Fixed camera, no cuts.'

const PERSON = 'one adult with short dark hair, a grey t-shirt and dark blue pajama trousers, barefoot'
/** Share of the clip spent on the player's attempt. The rest shows the outcome the engine decided. */
const ATTEMPT_SHARE = 0.4
/** Share of the clip spent on crossing the room, when the thing is on the other side. */
const WALK_SHARE = 0.4
const SMOKE = ['Thin smoke.', 'Thin smoke.', 'The smoke is thicker now.', 'Thick smoke fills the upper half of the space.'] as const

function caption(room: Room, smokeLevel: number, seconds: number, steps: readonly Step[], pose = ''): string {
  const { look, fire } = ROOM_TEXT[room]
  const smoke = SMOKE[Math.min(smokeLevel, SMOKE.length - 1)] ?? SMOKE[1]
  return writeCaption({
    person: PERSON, seconds, steps,
    scene: [look, fire, smoke, pose, WORLD_RULES].filter(Boolean).join(' '),
    lighting: `Dim light at night, ${room === 'hallway' || room === 'kitchen' ? 'with an orange glow from the fire' : 'cool and natural'}`,
  })
}

export interface ShotRequest {
  readonly clip: ClipKey
  readonly room: Room
  /** The player's own move, without its result. */
  readonly attempt?: string | undefined
  /** Set when the person has to cross the room first. */
  readonly walkTo?: Spot | undefined
  /** The ending, when the clip is shared with another action. */
  readonly outcome?: string | undefined
  readonly complication?: string | null | undefined
  readonly smokeLevel: number
  readonly seconds: number
}

/** The engine's outcome is named outright: FastPAN2 draws it and decides nothing. */
export function buildPrompt({ clip, room, attempt, walkTo, outcome: own, complication, smokeLevel, seconds }: ShotRequest): string {
  const { attempt: standard, outcome, fixed } = BEATS[clip]
  const left = walkTo ? 1 - WALK_SHARE : 1
  return caption(room, smokeLevel, seconds, [
    ...(walkTo ? [{ share: WALK_SHARE, action: WAYS[walkTo] }] : []),
    { share: left * ATTEMPT_SHARE, action: (!fixed && clean(attempt ?? '')) || standard },
    { share: left * (1 - ATTEMPT_SHARE), action: own ?? outcome, ...(complication ? { aside: clean(complication) } : {}) },
  ])
}

/** The walk out of the last room, filmed from where the last clip stopped. */
export const buildExitPrompt = (from: Room, to: Room, smokeLevel: number, seconds: number): string =>
  caption(from, smokeLevel, seconds, [{ share: 1, action: exitFrom(from, to) }])

export const buildStillPrompt = (room: Room, seconds: number): string =>
  caption(room, 1, seconds, [{ share: 1, action: 'stands still and looks around' }], ROOM_TEXT[room].pose)
