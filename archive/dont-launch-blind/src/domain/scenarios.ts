import type { Mission } from './schemas.ts'

export const SCENARIOS: readonly (Mission & { readonly scenarioId: string })[] = [
  {
    scenarioId: 'rover',
    title: 'Rover on a rocky slope',
    goal: 'Cross the steep rocky slope and stop on the flat ground beyond it, upright and undamaged.',
    scene: 'A six-wheeled exploration rover with a tall camera mast stands at the foot of a steep, loose, rocky slope in a reddish desert. Flat ground lies beyond the crest. Wide side view.',
    proposedPlan: 'Drive straight up the steepest part of the slope at full throttle, then turn hard left at the crest.',
  },
  {
    scenarioId: 'rocket',
    title: 'Rocket in a crosswind',
    goal: 'Lift off and climb vertically, clear of the launch tower.',
    scene: 'A slender white test rocket stands on a small concrete pad right beside a steel launch tower. A strong crosswind blows dust and flags toward the tower. Wide side view.',
    proposedPlan: 'Ignite at low thrust and lift off slowly while the crosswind blows toward the tower.',
  },
]

export const findScenario = (id: string): Mission | undefined => SCENARIOS.find(({ scenarioId }) => scenarioId === id)
