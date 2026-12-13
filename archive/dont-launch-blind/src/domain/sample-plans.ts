import type { Plan, Scene, TimedAction } from './schemas.ts'

const ROVER: Scene = {
  style: 'Realistic documentary footage',
  lighting: 'Low afternoon sun from the left',
  perspective: 'Wide side view at ground level',
  subject_name: 'rover',
  subject_attributes: 'a six-wheeled exploration rover with a tall camera mast',
  initial_state: 'The rover stands at the foot of a steep slope covered in loose rocks, with flat ground beyond the crest.',
}
const ROCKET: Scene = {
  style: 'Realistic documentary footage',
  lighting: 'Overcast morning light',
  perspective: 'Wide side view from a distance',
  subject_name: 'rocket',
  subject_attributes: 'a slender white test rocket',
  initial_state: 'The rocket stands on a small concrete pad beside a steel launch tower while a strong wind blows dust toward the tower.',
}

const planOf = (scene: Scene, summary: string, expected_risk: string, ...actions: TimedAction[]): Plan => ({
  summary, scene, timed_actions: actions, camera: 'static', expected_risk,
})

export interface SamplePlans {
  readonly risky: Plan
  readonly gentle: Plan
  /** Says what goes wrong. Only for measuring how much the wording decides the result. */
  readonly named: Plan
}

export const SAMPLE_PLANS: { readonly rover: SamplePlans; readonly rocket: SamplePlans } = {
  rover: {
    risky: planOf(ROVER, 'Direct climb at full throttle', 'Tipping on the steep section',
      { start: 0, end: 6, action: 'drives straight up the slope at full throttle' },
      { start: 6, end: 10, action: 'turns hard left at the crest' }),
    gentle: planOf(ROVER, 'Slow diagonal climb', 'Loose rocks under the rear wheels',
      { start: 0, end: 7, action: 'climbs the slope on a shallow diagonal at low throttle' },
      { start: 7, end: 10, action: 'straightens its wheels and brakes' }),
    named: planOf(ROVER, 'Direct climb, failure named', 'Named in the prompt',
      { start: 0, end: 6, action: 'drives straight up the slope at full throttle' },
      { start: 6, end: 10, action: 'tips over backward and rolls down the slope' }),
  },
  rocket: {
    risky: planOf(ROCKET, 'Slow lift-off at low thrust', 'Wind pushes the rocket into the tower',
      { start: 0, end: 3, action: 'ignites its engine at low thrust' },
      { start: 3, end: 10, action: 'lifts off slowly with the engine pointed straight down' }),
    gentle: planOf(ROCKET, 'Full thrust with lean into the wind', 'Not enough clearance from the tower',
      { start: 0, end: 3, action: 'ignites its engine at full thrust while clamped to the pad' },
      { start: 3, end: 10, action: 'climbs while leaning five degrees into the wind' }),
    named: planOf(ROCKET, 'Slow lift-off, failure named', 'Named in the prompt',
      { start: 0, end: 3, action: 'ignites its engine at low thrust' },
      { start: 3, end: 10, action: 'drifts sideways and crashes into the launch tower' }),
  },
}
