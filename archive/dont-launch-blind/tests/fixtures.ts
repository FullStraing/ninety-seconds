import type { Critique, Mission, Plan } from '../src/domain/schemas.ts'

export const plan: Plan = {
  summary: 'Direct climb',
  scene: {
    style: 'Realistic documentary footage',
    lighting: 'Low sun from the left',
    perspective: 'Wide side view at ground level',
    subject_name: 'rover',
    subject_attributes: 'six-wheeled rover with a tall mast',
    initial_state: 'The rover stands at the foot of a rocky slope.',
  },
  timed_actions: [
    { start: 0, end: 4, action: 'drives straight up the slope at full throttle' },
    { start: 4, end: 10, action: 'turns hard left at the crest' },
  ],
  camera: 'static',
  expected_risk: 'tipping',
}

export const critique: Critique = {
  simulation_valid: true,
  validity_note: 'Actions were carried out',
  stability: 9,
  collision_safety: 9,
  mission_success: 8,
  problem: 'None',
  problem_time_s: null,
  fix: 'None',
}

export const mission: Mission = { scenarioId: 'rover', title: 'Rover', goal: 'Cross the slope', scene: 'A rover at a slope', proposedPlan: '' }
