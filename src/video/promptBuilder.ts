import type { ClipKey } from '../engine/types.ts'
import { BEATS, exitFrom, ROOM_TEXT } from './scenes.ts'
import type { Room } from './scenes.ts'

/** Goes into every prompt word for word. The camera has no memory, so each clip is told the rules again. */
export const WORLD_RULES =
  'Fixed rules, true in every frame: one person only, the same person in the same clothes. Real physics and normal human movement. The room, the furniture and the fire stay where they are unless the person moves or breaks something, and nothing appears out of nowhere. Fixed camera, no cuts.'

const PERSON = 'one adult with short dark hair, a grey t-shirt and dark blue pajama trousers, barefoot'
/** Share of the clip spent on the player's attempt. The rest shows the outcome the engine decided. */
const ATTEMPT_SHARE = 0.4
const MAX_VISUAL = 160
const SMOKE = ['Thin smoke.', 'Thin smoke.', 'The smoke is thicker now.', 'Thick smoke fills the upper half of the space.'] as const

interface Step {
  readonly share: number
  readonly action: string
  readonly aside?: string
}

const clean = (text: string): string => text.replace(/[\s<>|]+/g, ' ').trim().replace(/^(the |a )?(player|person|man|woman|he|she|they)\s+/i, '').replace(/[.\s]+$/, '').slice(0, MAX_VISUAL)

function caption(room: Room, smokeLevel: number, seconds: number, steps: readonly Step[], pose = ''): string {
  const { look, fire } = ROOM_TEXT[room]
  const smoke = SMOKE[Math.min(smokeLevel, SMOKE.length - 1)] ?? SMOKE[1]
  const at = (index: number): number => Math.round(steps.slice(0, index).reduce((sum, { share }) => sum + share, 0) * seconds * 10) / 10
  return JSON.stringify({
    video_style: 'Realistic incident-record footage. One uninterrupted continuous shot, no cuts.',
    lighting: `Dim light at night, ${room === 'hallway' || room === 'kitchen' ? 'with an orange glow from the fire' : 'cool and natural'}`,
    perspective_view: 'Fixed wide shot, the whole person visible',
    subjects_lifecycle: [{ subject_id: '<|Subject1|>', display_name: 'person', subject_attribute: PERSON }],
    init_frame_visual_description: [look, fire, smoke, pose, WORLD_RULES].filter(Boolean).join(' '),
    events: steps.map(({ action, aside }, index) => {
      const range = `${at(index)} to ${index === steps.length - 1 ? seconds : at(index + 1)}`
      return {
        event_index: index,
        time_range_sec: range,
        event_description: `The person ${action}.${aside ? ` Meanwhile: ${aside}.` : ''}`,
        camera_motion: [{ time_range_sec: range, camera_motion: ['static'] }],
        contained_actions: [{ time_range_sec: range, action: `<|Subject1|> ${action}.` }],
      }
    }),
    quality: {
      video_quality: 'Sharp, realistic footage with natural motion and consistent object form.',
      text_logos_overlays: null,
      artifacts: null,
    },
  })
}

export interface ShotRequest {
  readonly clip: ClipKey
  readonly room: Room
  /** The player's own move, without its result. */
  readonly attempt?: string | undefined
  readonly complication?: string | null | undefined
  readonly smokeLevel: number
  readonly seconds: number
}

/** The engine's outcome is named outright: FastPAN2 draws it and decides nothing. */
export function buildPrompt({ clip, room, attempt, complication, smokeLevel, seconds }: ShotRequest): string {
  const { attempt: standard, outcome } = BEATS[clip]
  return caption(room, smokeLevel, seconds, [
    { share: ATTEMPT_SHARE, action: clean(attempt ?? '') || standard },
    { share: 1 - ATTEMPT_SHARE, action: outcome, ...(complication ? { aside: clean(complication) } : {}) },
  ])
}

/** The walk out of the last room, filmed from where the last clip stopped. */
export const buildExitPrompt = (from: Room, to: Room, smokeLevel: number, seconds: number): string =>
  caption(from, smokeLevel, seconds, [{ share: 1, action: exitFrom(from, to) }])

export const buildStillPrompt = (room: Room, seconds: number): string =>
  caption(room, 1, seconds, [{ share: 1, action: 'stands still and looks around' }], ROOM_TEXT[room].pose)
