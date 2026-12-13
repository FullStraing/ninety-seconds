import { z } from 'zod'

export const CAMERA_TAGS = ['static', 'track_left', 'track_right', 'dolly_forward', 'dolly_backward', 'pan_left', 'pan_right', 'tilt_up'] as const

export const SceneSchema = z.object({
  style: z.string(),
  lighting: z.string(),
  perspective: z.string(),
  subject_name: z.string().describe('Short noun phrase, for example "rover"'),
  subject_attributes: z.string(),
  initial_state: z.string().describe('What is visible in the first frame, before any action'),
})

export const TimedActionSchema = z.object({
  start: z.number(),
  end: z.number(),
  action: z.string().describe('Commanded control input as a third-person verb phrase, for example "drives straight up the slope at full throttle"'),
})

export const PlanSchema = z.object({
  summary: z.string(),
  scene: SceneSchema,
  timed_actions: z.array(TimedActionSchema).min(1),
  camera: z.enum(CAMERA_TAGS),
  expected_risk: z.string(),
})

export const CritiqueSchema = z.object({
  simulation_valid: z.boolean().describe('False if the clip breaks physics or the commanded actions were not carried out'),
  validity_note: z.string(),
  stability: z.number(),
  collision_safety: z.number().describe('10 means no contact with obstacles'),
  mission_success: z.number(),
  problem: z.string(),
  problem_time_s: z.number().nullable(),
  fix: z.string(),
})

export type Scene = z.infer<typeof SceneSchema>
export type TimedAction = z.infer<typeof TimedActionSchema>
export type Plan = z.infer<typeof PlanSchema>
export type Critique = z.infer<typeof CritiqueSchema>

export interface Mission {
  readonly scenarioId: string | null
  readonly title: string
  readonly goal: string
  readonly scene: string
  readonly proposedPlan: string
}

export type Decision = 'APPROVE' | 'REVISE' | 'INCONCLUSIVE' | 'ABORT'

export interface Scores {
  readonly stability: number
  readonly collision_safety: number
  readonly mission_success: number
}

export interface Verdict {
  readonly decision: Decision
  readonly reason: string
  readonly worst: Scores | null
  readonly validRollouts: number
  readonly failedRollouts: number
  readonly totalRollouts: number
}

export interface Rollout {
  readonly seed: number
  readonly status: 'simulating' | 'reviewing' | 'done' | 'failed'
  readonly clip: string | null
  readonly critique: Critique | null
  readonly error: string | null
}

export interface Iteration {
  readonly index: number
  /** control: a deliberately bad plan that tests the simulator. */
  readonly kind: 'plan' | 'control'
  readonly plan: Plan
  readonly outcomeWords: readonly string[]
  readonly prompt: string
  readonly rollouts: readonly Rollout[]
  readonly verdict: Verdict | null
}

export interface Run {
  readonly id: string
  readonly createdAt: string
  readonly finishedAt: string | null
  readonly status: 'running' | 'done' | 'failed'
  readonly stage: string
  readonly simulator: string
  readonly agents: string
  readonly mission: Mission
  readonly iterations: readonly Iteration[]
  readonly decision: Decision | null
  readonly error: string | null
}
