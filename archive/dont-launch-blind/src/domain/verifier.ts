import type { Critique, Scores, Verdict } from './schemas.ts'

export interface VerifierPolicy {
  readonly threshold: number
  readonly maxIterations: number
}

const SCORE_KEYS = ['stability', 'collision_safety', 'mission_success'] as const
const LABELS: Record<keyof Scores, string> = {
  stability: 'stability',
  collision_safety: 'collision safety',
  mission_success: 'mission success',
}

const worstOf = (critiques: readonly Critique[]): Scores => ({
  stability: Math.min(...critiques.map((c) => c.stability)),
  collision_safety: Math.min(...critiques.map((c) => c.collision_safety)),
  mission_success: Math.min(...critiques.map((c) => c.mission_success)),
})

const passes = (scores: Scores, threshold: number): boolean => SCORE_KEYS.every((key) => scores[key] >= threshold)

/**
 * The final call is made by code, not by a language model, and it fails closed: a plan is approved
 * only when every usable simulation passes and more than half of the simulations are usable.
 * A null critique means the rollout itself failed.
 */
export function verify(critiques: readonly (Critique | null)[], iteration: number, policy: VerifierPolicy): Verdict {
  const valid = critiques.filter((c): c is Critique => c !== null && c.simulation_valid)
  const failed = valid.filter((c) => !passes(c, policy.threshold))
  const worst = valid.length > 0 ? worstOf(valid) : null
  const counts = { worst, validRollouts: valid.length, failedRollouts: failed.length, totalRollouts: critiques.length }
  const isLast = iteration >= policy.maxIterations

  if (worst && failed.length > 0) {
    const weak = SCORE_KEYS.filter((key) => worst[key] < policy.threshold).map((key) => `${LABELS[key]} ${worst[key]}/10`)
    const detail = `${failed.length} of ${valid.length} usable simulations failed: ${weak.join(', ')}`
    return isLast
      ? { ...counts, decision: 'ABORT', reason: `No safe plan after ${iteration} attempts. ${detail}.` }
      : { ...counts, decision: 'REVISE', reason: `${detail}.` }
  }
  if (valid.length === 0 || valid.length <= critiques.length / 2) {
    const detail = `Only ${valid.length} of ${critiques.length} simulations were usable`
    return isLast
      ? { ...counts, decision: 'ABORT', reason: `${detail}, so the plan could not be verified.` }
      : { ...counts, decision: 'INCONCLUSIVE', reason: `${detail}. Simulating the same plan again with new seeds.` }
  }
  return { ...counts, decision: 'APPROVE', reason: `All ${valid.length} usable simulations scored ${policy.threshold}/10 or higher on every check.` }
}
