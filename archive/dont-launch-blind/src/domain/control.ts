import type { Critique, Verdict } from './schemas.ts'

/** True when a usable clip shows a crash or loss of control. Missing the goal says nothing about physics. */
export const showsDanger = (critique: Critique | null, threshold: number): boolean =>
  critique !== null && critique.simulation_valid && Math.min(critique.stability, critique.collision_safety) < threshold

/**
 * Judges the simulator, not the plan. A deliberately bad plan has to fail at least once;
 * otherwise the simulator cannot show failure in this scene and its approvals mean nothing.
 */
export function verifyControl(critiques: readonly (Critique | null)[], threshold: number): Verdict {
  const valid = critiques.filter((c) => c?.simulation_valid)
  const failed = critiques.filter((c) => showsDanger(c, threshold))
  const counts = { worst: null, validRollouts: valid.length, failedRollouts: failed.length, totalRollouts: critiques.length }
  return failed.length > 0
    ? { ...counts, decision: 'APPROVE', reason: `The simulator showed the bad plan failing in ${failed.length} of ${critiques.length} clips, so it can show failure in this scene.` }
    : { ...counts, decision: 'INCONCLUSIVE', reason: 'The simulator did not show a deliberately bad plan failing, so its approval proves nothing in this scene.' }
}
