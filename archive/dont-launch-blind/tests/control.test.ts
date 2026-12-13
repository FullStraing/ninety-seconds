import { describe, expect, it, vi } from 'vitest'
import type { Agents } from '../src/agents/types.ts'
import type { Critique } from '../src/domain/schemas.ts'
import { showsDanger, verifyControl } from '../src/domain/control.ts'
import { createRun, runLoop } from '../src/loop.ts'
import type { LoopDeps } from '../src/loop.ts'
import { critique, mission, plan } from './fixtures.ts'

const settings = { seconds: 10, seedsPerPlan: 2, maxIterations: 3, threshold: 7, promptMode: 'raw' as const, controlCheck: true }
const crash: Critique = { ...critique, stability: 1 }
const offTarget: Critique = { ...critique, mission_success: 2 }
const broken: Critique = { ...crash, simulation_valid: false }
const reckless = { ...plan, summary: 'Reckless', scene: { ...plan.scene, initial_state: 'A cliff edge.' } }

function setup(critic: Agents['critique'], overrides: Partial<Agents> = {}) {
  const simulate = vi.fn<LoopDeps['simulator']['simulate']>(async () => new Uint8Array([1]))
  const control = vi.fn(async () => reckless)
  const agents: Agents = { name: 'test', plan: async () => plan, revise: async () => plan, critique: critic, control, ...overrides }
  const media = { saveClip: async (_: string, name: string) => name, sampleFrames: async () => [], firstFrame: async () => new Uint8Array([7]) }
  const start = () => runLoop(createRun('run-00000001', mission, { simulator: 'test', agents: 'test' }), null, { agents, simulator: { name: 'test', simulate }, media, onUpdate: async () => undefined }, settings)
  return { start, simulate, control }
}
const criticFor = (control: Critique): Agents['critique'] => async (request) => (request.plan.summary === 'Reckless' ? control : critique)

describe('control check', () => {
  it('counts only a visible crash or loss of control, not a missed goal or a broken clip', () => {
    expect(showsDanger(crash, 7)).toBe(true)
    expect(showsDanger(offTarget, 7)).toBe(false)
    expect(showsDanger(broken, 7)).toBe(false)
    expect(showsDanger(null, 7)).toBe(false)
  })
  it('passes when at least one clip shows the failure', () => {
    expect(verifyControl([critique, crash], 7)).toMatchObject({ decision: 'APPROVE', failedRollouts: 1, totalRollouts: 2 })
    expect(verifyControl([critique, critique], 7).decision).toBe('INCONCLUSIVE')
    expect(verifyControl([broken, null], 7).decision).toBe('INCONCLUSIVE')
  })
  it('approves a first plan once the simulator fails the bad one, in the same scene with the same seeds', async () => {
    const { start, simulate } = setup(criticFor(crash))
    const run = await start()
    expect(run.decision).toBe('APPROVE')
    expect(run.iterations.map(({ kind }) => kind)).toEqual(['plan', 'control'])
    expect(run.iterations[1]?.plan.scene).toEqual(plan.scene)
    expect(simulate.mock.calls.map(([r]) => r.seed)).toEqual([1000, 1001, 1000, 1001])
  })
  it('refuses to approve when the simulator shows the bad plan as fine', async () => {
    const run = await setup(criticFor(critique)).start()
    expect(run).toMatchObject({ status: 'done', decision: 'INCONCLUSIVE' })
    expect(run.iterations[1]?.verdict?.reason).toMatch(/proves nothing/)
  })
  it('spends no extra clips when an earlier attempt already crashed', async () => {
    const critic = vi.fn().mockResolvedValueOnce(crash).mockResolvedValueOnce(crash).mockResolvedValue(critique)
    const { start, simulate, control } = setup(critic)
    expect((await start()).decision).toBe('APPROVE')
    expect(control).not.toHaveBeenCalled()
    expect(simulate).toHaveBeenCalledTimes(4)
  })
  it('still runs the control when earlier attempts only missed the goal', async () => {
    const critic = vi.fn().mockResolvedValueOnce(offTarget).mockResolvedValueOnce(offTarget).mockResolvedValueOnce(critique).mockResolvedValueOnce(critique).mockResolvedValue(crash)
    const { start, control } = setup(critic)
    expect((await start()).decision).toBe('APPROVE')
    expect(control).toHaveBeenCalledTimes(1)
  })
})
