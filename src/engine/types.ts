import { z } from 'zod'

export const ACTIONS = [
  'go_front_door', 'go_window', 'open_window', 'break_window', 'go_bathroom', 'wet_towel', 'call_rescue',
  'use_elevator', 'go_kitchen', 'crawl_low', 'shout_help', 'wait', 'other',
  'signal_window', 'seal_door', 'go_bedroom',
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
  readonly door_sealed: boolean
  readonly signaled: boolean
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
  /** Played by the game itself, after SKIP TO REPORT. */
  readonly isAuto?: true
}

/** A future the player watched before deciding. Taken futures became a turn, discarded ones cost thinking time. */
export interface FutureRecord {
  readonly number: number
  /** Seconds left when the player watched it. */
  readonly at: number
  readonly input: string
  readonly action: Action
  readonly outcome: Outcome
  readonly line: string
  /** It would have hurt, or led nowhere near safety, by the same rule the score uses. */
  readonly dangerous: boolean
  /** unlived: one of the three futures that the player did not choose. */
  readonly choice: 'taken' | 'discarded' | 'unlived'
  /** Set for the three futures the game proposed. */
  readonly strategy: 'fast' | 'safe' | 'creative' | null
  /** The turn it became, for a taken future. */
  readonly turn: number | null
  /** What would have been left after it. */
  readonly after: { readonly time: number; readonly gauge: number }
}

/** Moves the game will not play or film. They cost no turn. */
export const REFUSALS = ['jump', 'violence', 'unreal'] as const

/** A place the player says they go to as part of another move, such as "go to the bathroom and wet a towel". */
export const PLACES = ['none', 'bedroom', 'window', 'bathroom', 'balcony'] as const
export type Place = (typeof PLACES)[number]

export const ParsedActionSchema = z.object({
  action: z.enum(ACTIONS),
  refusal: z.enum(['none', ...REFUSALS]),
  goes_to: z.enum(PLACES).describe('Only a place the player text itself says they go to, otherwise none'),
  detail: z.string().describe('What the player does, under 12 words'),
  visual: z.string().describe('The attempt only, as a third-person verb phrase under 16 words, for example "swings a wooden chair at the window". Never say how it turns out.'),
})
export type ParsedAction = z.infer<typeof ParsedActionSchema>
