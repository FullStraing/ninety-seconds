import type { Plan } from '../domain/schemas.ts'

export type MockOutcome = 'tips' | 'crosses' | 'drifts'

/** Scripted result for the offline demo. This is not a simulation. */
export function mockOutcome(plan: Plan): MockOutcome {
  if (plan.scene.subject_name === 'rocket') return 'drifts'
  return plan.timed_actions.some(({ action }) => action.includes('diagonal')) ? 'crosses' : 'tips'
}
