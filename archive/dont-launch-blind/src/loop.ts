import type { Agents, PlanRequest } from './agents/types.ts'
import { buildCaption, buildTextPrompt, fitActions } from './domain/caption.ts'
import { showsDanger, verifyControl } from './domain/control.ts'
import { findOutcomeWords } from './domain/neutrality.ts'
import type { Critique, Decision, Iteration, Mission, Plan, Rollout, Run, Verdict } from './domain/schemas.ts'
import { verify } from './domain/verifier.ts'
import type { VerifierPolicy } from './domain/verifier.ts'
import type { Frame } from './media/frames.ts'
import type { Simulator, StartImage } from './simulators/types.ts'

export interface Media {
  saveClip(runId: string, name: string, video: Uint8Array): Promise<string>
  sampleFrames(path: string): Promise<readonly Frame[]>
  firstFrame(path: string): Promise<Uint8Array>
}

export interface LoopDeps {
  readonly agents: Agents
  readonly simulator: Simulator
  readonly media: Media
  readonly onUpdate: (run: Run) => Promise<void>
}

export interface LoopSettings extends VerifierPolicy {
  readonly seconds: number
  readonly seedsPerPlan: number
  readonly promptMode: 'raw' | 'rewrite'
  /** Approve only if the simulator has shown a failure in this scene. */
  readonly controlCheck: boolean
}

interface RolloutResult {
  readonly rollout: Rollout
  readonly path: string | null
}

const BASE_SEED = 1000
const MAX_REDRAFTS = 2
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export function createRun(id: string, mission: Mission, names: { simulator: string; agents: string }): Run {
  return {
    id,
    createdAt: new Date().toISOString(),
    finishedAt: null,
    status: 'running',
    stage: 'Planning',
    ...names,
    mission,
    iterations: [],
    decision: null,
    error: null,
  }
}

/** Plan, simulate, criticise, revise. Returns the finished run and never throws. */
export async function runLoop(initial: Run, image: StartImage | null, deps: LoopDeps, settings: LoopSettings): Promise<Run> {
  const { agents, simulator, media } = deps
  let run = initial
  let startImage = image

  const update = async (patch: Partial<Run>): Promise<void> => {
    run = { ...run, ...patch }
    await deps.onUpdate(run)
  }
  const updateIteration = (index: number, change: (iteration: Iteration) => Iteration): Promise<void> =>
    update({ iterations: run.iterations.map((iteration) => (iteration.index === index ? change(iteration) : iteration)) })

  /** Rewrites drafts that name an outcome. A prompt that still does is never simulated: it would prove nothing. */
  async function draft(write: (request: PlanRequest) => Promise<Plan>): Promise<Plan> {
    let bannedWords: readonly string[] = []
    for (let redraft = 0; redraft <= MAX_REDRAFTS; redraft += 1) {
      const plan = await write({ mission: run.mission, seconds: settings.seconds, image: startImage, bannedWords })
      const words = findOutcomeWords(plan)
      if (words.length === 0) return { ...plan, timed_actions: [...fitActions(plan.timed_actions, settings.seconds)] }
      bannedWords = [...new Set([...bannedWords, ...words])]
    }
    throw new Error(`The plan keeps naming an outcome (${bannedWords.join(', ')}), so nothing was simulated. Reword the proposed plan and try again.`)
  }

  async function rollOut(index: number, plan: Plan, prompt: string, seed: number): Promise<RolloutResult> {
    let rollout: Rollout = { seed, status: 'simulating', clip: null, critique: null, error: null }
    const patch = async (change: Partial<Rollout>): Promise<void> => {
      rollout = { ...rollout, ...change }
      await updateIteration(index, (it) => ({ ...it, rollouts: it.rollouts.map((r) => (r.seed === seed ? rollout : r)) }))
    }
    let path: string | null = null
    try {
      const video = await simulator.simulate({ plan, prompt, seconds: settings.seconds, seed, image: startImage })
      const clip = `attempt-${index}-seed-${seed}.mp4`
      path = await media.saveClip(run.id, clip, video)
      await patch({ clip, status: 'reviewing' })
      const frames = await media.sampleFrames(path)
      const critique = await agents.critique({ mission: run.mission, plan, seconds: settings.seconds, frames })
      await patch({ critique, status: 'done' })
    } catch (error) {
      await patch({ status: 'failed', error: messageOf(error) })
    }
    return { rollout, path }
  }

  async function attempt(index: number, plan: Plan, firstSeed: number, kind: Iteration['kind'] = 'plan'): Promise<{ verdict: Verdict; critiques: readonly Critique[] }> {
    const prompt = settings.promptMode === 'raw' ? buildCaption(plan, settings.seconds) : buildTextPrompt(plan, settings.seconds)
    const seeds = Array.from({ length: settings.seedsPerPlan }, (_, offset) => firstSeed + offset)
    const iteration: Iteration = {
      index,
      kind,
      plan,
      outcomeWords: findOutcomeWords(plan),
      prompt,
      rollouts: seeds.map((seed) => ({ seed, status: 'simulating', clip: null, critique: null, error: null })),
      verdict: null,
    }
    await update({ stage: kind === 'plan' ? `Simulating attempt ${index}` : 'Testing the simulator with a deliberately bad plan', iterations: [...run.iterations, iteration] })
    const results = await Promise.all(seeds.map((seed) => rollOut(index, plan, prompt, seed)))
    const firstError = results.find(({ rollout }) => rollout.error)?.rollout.error
    if (results.every(({ rollout }) => rollout.status === 'failed')) throw new Error(firstError ?? 'Every simulation failed')

    // Reuse one first frame for later attempts, so only the plan changes between them.
    // An unusable clip must not set the scene for the rest of the run.
    const path = results.find(({ rollout }) => rollout.critique?.simulation_valid)?.path
    if (!startImage && path) startImage = { bytes: await media.firstFrame(path), mime: 'image/jpeg' }

    const reviews = results.map(({ rollout }) => rollout.critique)
    const verdict = kind === 'plan' ? verify(reviews, index, settings) : verifyControl(reviews, settings.threshold)
    await updateIteration(index, (it) => ({ ...it, verdict }))
    return { verdict, critiques: results.flatMap(({ rollout }) => (rollout.critique ? [rollout.critique] : [])) }
  }

  const finish = async (decision: Decision): Promise<Run> => {
    await update({ status: 'done', stage: 'Finished', decision, finishedAt: new Date().toISOString() })
    return run
  }

  const hasSeenFailure = (): boolean =>
    run.iterations.some(({ rollouts }) => rollouts.some(({ critique }) => showsDanger(critique, settings.threshold)))

  /** An approval stands only if the simulator can show failure here. */
  async function confirmApproval(index: number, approved: Plan, seed: number): Promise<Decision> {
    if (!settings.controlCheck || hasSeenFailure()) return 'APPROVE'
    await update({ stage: 'Writing a deliberately bad plan' })
    const bad = await draft((request) => agents.control({ ...request, approved }))
    const { verdict } = await attempt(index + 1, { ...bad, scene: approved.scene }, seed, 'control')
    return verdict.decision
  }

  try {
    await update({})
    let plan = await draft((request) => agents.plan(request))
    const { scene } = plan
    let seed = BASE_SEED
    for (let index = 1; ; index += 1) {
      const { verdict, critiques } = await attempt(index, plan, seed)
      if (verdict.decision === 'ABORT') return finish('ABORT')
      if (verdict.decision === 'APPROVE') return finish(await confirmApproval(index, plan, seed))
      if (verdict.decision === 'INCONCLUSIVE') {
        seed += settings.seedsPerPlan
        continue
      }
      await update({ stage: 'Revising the plan' })
      const previous = plan
      const revised = await draft((request) => agents.revise({ ...request, previous, verdict, critiques }))
      plan = { ...revised, scene }
    }
  } catch (error) {
    await update({ status: 'failed', stage: 'Stopped', error: messageOf(error), finishedAt: new Date().toISOString() })
    return run
  }
}
