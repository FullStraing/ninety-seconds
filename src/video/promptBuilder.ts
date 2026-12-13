import type { ClipKey } from '../engine/types.ts'
import { BEATS, SCENE_TEXT } from './scenes.ts'
import type { Scene } from './scenes.ts'

/** Goes into every prompt word for word. The camera has no memory, so each clip is told the rules again. */
export const FIXED_WORLD_FACTS =
  'Fixed world facts, must stay true in every frame: the front door is blocked by fire and thick smoke and cannot be opened. The elevator is dead. Smoke fills the upper half of the room. One person only. Fixed camera, incident-record style, timestamp overlay feel, realistic apartment interior.'

const PERSON = 'one adult with short dark hair, a grey t-shirt and dark blue pajama trousers, barefoot'
/** Share of the clip spent on the player's attempt. The rest shows the outcome the engine decided. */
const ATTEMPT_SHARE = 0.4
/** Naming the kitchen glow elsewhere drew an oven into the bathroom. */
const NEAR_FIRE: readonly Scene[] = ['hallway', 'kitchen', 'balcony', 'ladder']
const MAX_VISUAL = 160

export interface ShotRequest {
  readonly clip: ClipKey
  readonly scene: Scene
  /** The player's own move, without its result. */
  readonly attempt?: string | undefined
  readonly complication?: string | null | undefined
  readonly seconds: number
  /** Off only for the stills, where the facts would draw a door and an elevator into every room. */
  readonly facts?: boolean
}

const clean = (text: string): string => text.replace(/[\s<>|]+/g, ' ').trim().replace(/^(the |a )?(player|person|man|woman|he|she|they)\s+/i, '').replace(/[.\s]+$/, '').slice(0, MAX_VISUAL)

/** FastPAN2's structured caption. The engine's outcome is named outright: the model draws it and decides nothing. */
export function buildPrompt({ clip, scene, attempt, complication, seconds, facts = true }: ShotRequest): string {
  const beat = BEATS[clip]
  const split = Math.round(seconds * ATTEMPT_SHARE * 10) / 10
  const aside = complication ? ` Meanwhile: ${clean(complication)}.` : ''
  const steps = [
    { range: `0 to ${split}`, action: clean(attempt ?? '') || beat.attempt, aside: '' },
    { range: `${split} to ${seconds}`, action: beat.outcome, aside },
  ]
  return JSON.stringify({
    video_style: 'Realistic incident-record footage. One uninterrupted continuous shot, no cuts.',
    lighting: NEAR_FIRE.includes(scene) ? 'Dim emergency lighting at night, strong orange fire glow, light catching the smoke' : 'Dim emergency lighting at night, light catching the smoke',
    perspective_view: 'Fixed wide shot, the whole person visible',
    subjects_lifecycle: [{ subject_id: '<|Subject1|>', display_name: 'person', subject_attribute: PERSON }],
    init_frame_visual_description: facts ? `${SCENE_TEXT[scene]} ${FIXED_WORLD_FACTS}` : SCENE_TEXT[scene],
    events: steps.map((step, index) => ({
      event_index: index,
      time_range_sec: step.range,
      event_description: `The person ${step.action}.${step.aside}`,
      camera_motion: [{ time_range_sec: step.range, camera_motion: ['static'] }],
      contained_actions: [{ time_range_sec: step.range, action: `<|Subject1|> ${step.action}.` }],
    })),
    quality: {
      video_quality: 'Sharp, realistic footage with natural motion and consistent object form.',
      text_logos_overlays: null,
      artifacts: null,
    },
  })
}
