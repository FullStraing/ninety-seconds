import type { Critique, Mission, Plan, Verdict } from '../domain/schemas.ts'
import type { Frame } from '../media/frames.ts'
import type { StartImage } from '../simulators/types.ts'

export interface PlanRequest {
  readonly mission: Mission
  readonly seconds: number
  readonly image: StartImage | null
  /** Outcome words found in the previous draft, which must be removed. */
  readonly bannedWords: readonly string[]
}

export interface ReviseRequest extends PlanRequest {
  readonly previous: Plan
  readonly verdict: Verdict
  readonly critiques: readonly Critique[]
}

export interface ControlRequest extends PlanRequest {
  readonly approved: Plan
}

export interface CritiqueRequest {
  readonly mission: Mission
  readonly plan: Plan
  readonly seconds: number
  readonly frames: readonly Frame[]
}

export interface Agents {
  readonly name: string
  plan(request: PlanRequest): Promise<Plan>
  critique(request: CritiqueRequest): Promise<Critique>
  revise(request: ReviseRequest): Promise<Plan>
  /** Writes a deliberately bad plan for the same scene, to test the simulator. */
  control(request: ControlRequest): Promise<Plan>
}
