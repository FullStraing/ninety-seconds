import type { Agents } from '../agents/types.ts'
import { SAMPLE_PLANS } from '../domain/sample-plans.ts'
import type { Critique, Mission, Plan } from '../domain/schemas.ts'
import { mockOutcome } from './outcome.ts'
import type { MockOutcome } from './outcome.ts'

type Scenario = keyof typeof SAMPLE_PLANS

const CLAMPED_LAUNCH: Plan = {
  ...SAMPLE_PLANS.rocket.gentle,
  summary: 'Full thrust before release',
  expected_risk: 'Wind still pushes toward the tower',
  timed_actions: [
    { start: 0, end: 3, action: 'ignites its engine at full thrust while clamped to the pad' },
    { start: 3, end: 10, action: 'releases its clamps and climbs' },
  ],
}
const REVISED: Record<Scenario, readonly Plan[]> = {
  rover: [SAMPLE_PLANS.rover.gentle],
  rocket: [CLAMPED_LAUNCH, SAMPLE_PLANS.rocket.gentle],
}

const CRITIQUES: Record<MockOutcome, Critique> = {
  tips: {
    simulation_valid: true, validity_note: 'The rover carried out the commanded climb.',
    stability: 3, collision_safety: 6, mission_success: 2,
    problem: 'The rover pitches backward on the steep section.', problem_time_s: 6,
    fix: 'Climb on a shallow diagonal at low throttle.',
  },
  crosses: {
    simulation_valid: true, validity_note: 'The rover carried out both actions.',
    stability: 9, collision_safety: 8, mission_success: 9,
    problem: 'None visible.', problem_time_s: null, fix: 'No change needed.',
  },
  drifts: {
    simulation_valid: true, validity_note: 'The rocket lifted off as commanded.',
    stability: 4, collision_safety: 2, mission_success: 2,
    problem: 'The rocket drifts sideways into the launch tower.', problem_time_s: 5,
    fix: 'Use more thrust at release and lean into the wind.',
  },
}

function scenarioOf({ scenarioId }: Mission): Scenario {
  if (scenarioId === 'rover' || scenarioId === 'rocket') return scenarioId
  throw new Error('The offline demo only knows the built-in scenarios. Add API keys to test your own.')
}

export function createMockAgents(): Agents {
  return {
    name: 'mock',
    plan: async ({ mission }) => {
      const scenario = scenarioOf(mission)
      const asksForDiagonal = scenario === 'rover' && mission.proposedPlan.toLowerCase().includes('diagonal')
      return SAMPLE_PLANS[scenario][asksForDiagonal ? 'gentle' : 'risky']
    },
    control: async ({ mission }) => SAMPLE_PLANS[scenarioOf(mission)].risky,
    revise: async ({ mission, previous }) => {
      const options = REVISED[scenarioOf(mission)]
      const next = options.findIndex(({ summary }) => summary === previous.summary) + 1
      return options[next] ?? previous
    },
    critique: async ({ plan }) => CRITIQUES[mockOutcome(plan)],
  }
}
