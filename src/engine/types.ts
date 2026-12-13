import { z } from 'zod'

export const ACTIONS = [
  'go_front_door', 'go_window', 'open_window', 'break_window', 'go_bathroom', 'wet_towel', 'call_rescue',
  'use_elevator', 'go_kitchen', 'crawl_low', 'shout_help', 'wait', 'other',
] as const
export type Action = (typeof ACTIONS)[number]

export type Location = 'bedroom' | 'hallway' | 'bathroom' | 'kitchen_door' | 'window' | 'balcony' | 'outside'
export type Outcome = 'success' | 'blocked' | 'dangerous'
export type Ending = 'escaped_window' | 'rescued' | 'failed_smoke' | 'failed_fire'

/** One entry per clip in the fallback library. */
export const CLIP_KEYS = [
  'intro', 'blocked_door', 'window_jammed', 'break_window', 'wet_towel', 'call_rescue', 'kitchen_danger',
  'escape_window', 'rescued', 'failed_smoke', 'wait', 'go_bathroom', 'to_balcony', 'too_high', 'crawl_low',
] as const
export type ClipKey = (typeof CLIP_KEYS)[number]

export interface Flags {
  readonly front_door_blocked: boolean
  readonly elevator_dead: boolean
  readonly window_jammed: boolean
  /** The player has already pulled the jammed window once. */
  readonly window_tried: boolean
  readonly window_open: boolean
  readonly called_rescue: boolean
  readonly wet_towel: boolean
}

export interface World {
  readonly turn: number
  readonly max_turns: number
  readonly time_left_sec: number
  readonly oxygen: number
  readonly location: Location
  readonly fire_level: number
  readonly smoke_level: number
  readonly flags: Flags
}

export interface Complication {
  readonly text: string
  readonly oxygen: number
}

export interface TurnRecord {
  readonly turn: number
  readonly input: string
  readonly action: Action
  readonly outcome: Outcome
  readonly line: string
  readonly complication: string | null
  readonly clip: ClipKey
  readonly after: World
}

/** Moves the game will not play or film. They cost no turn. */
export const REFUSALS = ['jump', 'violence', 'unreal'] as const

export const ParsedActionSchema = z.object({
  action: z.enum(ACTIONS),
  refusal: z.enum(['none', ...REFUSALS]),
  detail: z.string().describe('What the player does, under 12 words'),
  visual: z.string().describe('The attempt only, as a third-person verb phrase under 16 words, for example "swings a bedside lamp at the window". Never say how it turns out.'),
})
export type ParsedAction = z.infer<typeof ParsedActionSchema>

export const DebriefSchema = z.object({
  score: z.number(),
  verdict: z.string(),
  decisions: z.array(z.object({
    turn: z.number(),
    player_did: z.string(),
    assessment: z.enum(['good', 'risky', 'fatal']),
    why: z.string(),
    better: z.string(),
  })),
  top_3_lessons: z.array(z.string()),
  real_world_rule: z.string(),
})
export type Debrief = z.infer<typeof DebriefSchema>
