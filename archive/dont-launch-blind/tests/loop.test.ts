import { describe, expect, it, vi } from 'vitest'
import type { Agents } from '../src/agents/types.ts'
import type { Run } from '../src/domain/schemas.ts'
import { createRun, runLoop } from '../src/loop.ts'
import type { LoopDeps } from '../src/loop.ts'
import { critique, mission, plan } from './fixtures.ts'

const settings = { seconds: 10, seedsPerPlan: 2, maxIterations: 3, threshold: 7, promptMode: 'raw' as const, controlCheck: false }
const bad = { ...critique, stability: 2 }
const run = () => createRun('run-00000001', mission, { simulator: 'test', agents: 'test' })

function setup(overrides: Partial<Agents> = {}) {
  const updates: Run[] = []
  const agents = { name: 'test', plan: vi.fn(async () => plan), critique: vi.fn(async () => critique), revise: vi.fn(async () => ({ ...plan, summary: 'Revised' })), control: async () => plan, ...overrides }
  const simulate = vi.fn<LoopDeps['simulator']['simulate']>(async () => new Uint8Array([1]))
  const media = { saveClip: async (_: string, name: string) => name, sampleFrames: async () => [], firstFrame: async () => new Uint8Array([7]) }
  return { updates, agents, simulate, deps: { agents, simulator: { name: 'test', simulate }, media, onUpdate: async (r: Run) => { updates.push(r) } } }
}

describe('runLoop', () => {
  it('revises a failed plan, then approves', async () => {
    const critic = vi.fn().mockResolvedValueOnce(bad).mockResolvedValueOnce(bad).mockResolvedValue(critique)
    const { deps, simulate } = setup({ critique: critic })
    const done = await runLoop(run(), null, deps, settings)
    expect(done).toMatchObject({ status: 'done', decision: 'APPROVE' })
    expect(done.iterations.map((i) => i.verdict?.decision)).toEqual(['REVISE', 'APPROVE'])
    // Same seeds and the same first frame in both attempts, so only the plan differs.
    expect(simulate.mock.calls.map(([r]) => r.seed)).toEqual([1000, 1001, 1000, 1001])
    expect(simulate.mock.calls[0]?.[0].image).toBeNull()
    expect(simulate.mock.calls[2]?.[0].image?.bytes).toEqual(new Uint8Array([7]))
  })
  it('aborts after three failed attempts', async () => {
    const { deps } = setup({ critique: async () => bad })
    const done = await runLoop(run(), null, deps, settings)
    expect(done.decision).toBe('ABORT')
    expect(done.iterations).toHaveLength(3)
  })
  it('keeps the plan and changes seeds when simulations are unusable', async () => {
    const { deps, simulate, agents } = setup({ critique: async () => ({ ...critique, simulation_valid: false }) })
    const done = await runLoop(run(), null, deps, settings)
    expect(done.decision).toBe('ABORT')
    expect(agents.revise).not.toHaveBeenCalled()
    expect(new Set(simulate.mock.calls.map(([r]) => r.seed)).size).toBe(6)
  })
  it('keeps the scene fixed even if the reviser changes it', async () => {
    const changed = { ...plan, scene: { ...plan.scene, initial_state: 'A flat parking lot.' } }
    const { deps } = setup({ critique: async () => bad, revise: async () => changed })
    const done = await runLoop(run(), null, deps, settings)
    expect(done.iterations[1]?.plan.scene).toEqual(plan.scene)
  })
  it('asks for a rewrite when the draft names an outcome', async () => {
    const leaky = { ...plan, timed_actions: [{ start: 0, end: 10, action: 'crosses safely' }] }
    const planner = vi.fn().mockResolvedValueOnce(leaky).mockResolvedValueOnce(plan)
    const { deps } = setup({ plan: planner })
    const done = await runLoop(run(), null, deps, settings)
    expect(planner.mock.calls[1]?.[0].bannedWords).toEqual(['safely'])
    expect(done.iterations[0]?.outcomeWords).toEqual([])
  })
  it('never simulates a prompt that still names an outcome', async () => {
    const leaky = { ...plan, timed_actions: [{ start: 0, end: 10, action: 'crosses safely' }] }
    const { deps, simulate } = setup({ plan: async () => leaky })
    expect((await runLoop(run(), null, deps, settings)).error).toMatch(/safely/)
    expect(simulate).not.toHaveBeenCalled()
  })
  it('does not take the opening frame from an unusable clip', async () => {
    const { deps, simulate } = setup({ critique: async () => ({ ...critique, simulation_valid: false }) })
    await runLoop(run(), null, deps, settings)
    expect(simulate.mock.calls.every(([r]) => r.image === null)).toBe(true)
  })
  it('gives the critic the same timings as the simulator', async () => {
    const gappy = { ...plan, timed_actions: [{ start: 1, end: 4, action: 'drives' }, { start: 5, end: 8, action: 'turns' }] }
    const critic = vi.fn(async () => critique)
    const { deps } = setup({ plan: async () => gappy, critique: critic })
    const done = await runLoop(run(), null, deps, settings)
    expect(done.iterations[0]?.plan.timed_actions.map(({ start, end }) => [start, end])).toEqual([[0, 4], [4, 10]])
    expect(critic).toHaveBeenCalledWith(expect.objectContaining({ plan: done.iterations[0]?.plan }))
  })
  it('continues when one rollout fails and stops when all do', async () => {
    const partial = setup()
    partial.simulate.mockRejectedValueOnce(new Error('no capacity'))
    expect((await runLoop(run(), null, partial.deps, settings)).decision).toBe('APPROVE')
    const total = setup()
    total.simulate.mockRejectedValue(new Error('no capacity'))
    expect(await runLoop(run(), null, total.deps, settings)).toMatchObject({ status: 'failed', decision: null, error: 'no capacity' })
  })
})
