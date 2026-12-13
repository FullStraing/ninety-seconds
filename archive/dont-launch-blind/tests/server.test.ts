import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../src/config.ts'
import { SCENARIOS } from '../src/domain/scenarios.ts'
import type { Run } from '../src/domain/schemas.ts'
import { createMockAgents } from '../src/mock/agents.ts'
import { createMockSimulator } from '../src/mock/simulator.ts'
import { createApp } from '../src/server/app.ts'
import { detectImage, parseRunInput } from '../src/server/input.ts'
import { createRunStore } from '../src/store.ts'

const settings = { seconds: 5, seedsPerPlan: 1, maxIterations: 3, threshold: 7, promptMode: 'raw' as const, controlCheck: true }
const [rover, rocket] = SCENARIOS

async function setup() {
  const root = relative(process.cwd(), await mkdtemp(join(tmpdir(), 'dlb-runs-')))
  const store = createRunStore(root)
  const app = createApp({ agents: createMockAgents(), simulator: createMockSimulator(), store, settings })
  const post = (body: unknown, type = 'application/json') => app.request('/api/runs', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) })
  const finish = async (id: string): Promise<Run> =>
    vi.waitFor(async () => {
      const { data } = (await (await app.request(`/api/runs/${id}`)).json()) as { data: Run }
      expect(data.status).not.toBe('running')
      return data
    }, { timeout: 25_000, interval: 100 })
  return { root, app, post, finish }
}
const idOf = async (response: Response) => ((await response.json()) as { data: { id: string } }).data.id

describe('offline demo, end to end with real ffmpeg', () => {
  it('rover: rejects the direct climb and approves the diagonal one', async () => {
    const { app, post, finish } = await setup()
    const response = await post(rover)
    expect(response.status).toBe(202)
    const run = await finish(await idOf(response))
    expect(run).toMatchObject({ decision: 'APPROVE', error: null, simulator: 'mock' })
    expect(run.iterations).toHaveLength(2)
    const clip = await app.request(`/api/runs/${run.id}/clips/${run.iterations[0]?.rollouts[0]?.clip}`, { headers: { Range: 'bytes=0-99' } })
    expect(clip.status).toBe(206)
    expect(clip.headers.get('Content-Type')).toBe('video/mp4')
  })
  it('rover with a good first plan: tests the simulator before approving', async () => {
    const { post, finish } = await setup()
    const run = await finish(await idOf(await post({ ...rover, proposedPlan: 'Climb on a shallow diagonal at low throttle.' })))
    expect(run.decision).toBe('APPROVE')
    expect(run.iterations.map(({ kind }) => kind)).toEqual(['plan', 'control'])
  })
  it('rocket: aborts', async () => {
    const { post, finish } = await setup()
    expect(await finish(await idOf(await post(rocket)))).toMatchObject({ decision: 'ABORT' })
  })
  it('allows one run at a time and refuses custom missions without live agents', async () => {
    const { post, finish } = await setup()
    const first = await post({ goal: 'Land on the roof', scene: 'A drone over a roof' })
    expect((await post(rover)).status).toBe(409)
    expect((await finish(await idOf(first))).error).toMatch(/built-in scenarios/)
  })
})

describe('server input', () => {
  it('rejects bad requests', async () => {
    const { app, post } = await setup()
    expect((await post({ goal: 'x' })).status).toBe(400)
    expect((await post(rover, 'text/plain')).status).toBe(415)
    expect((await app.request('/api/runs/nope')).status).toBe(404)
    expect((await app.request('/api/runs/..%2F..%2Fsrc/clips/attempt-1-seed-1.mp4')).status).toBe(404)
  })
  it('checks image bytes', () => {
    expect(detectImage(new Uint8Array([0xff, 0xd8, 0xff, 0]))).toBe('image/jpeg')
    expect(() => parseRunInput({ goal: 'Cross the slope', imageBase64: Buffer.from('<svg/>').toString('base64') })).toThrow(/PNG, JPEG or WebP/)
  })
  it('marks a run cut off by a restart as failed', async () => {
    const { root, app } = await setup()
    await mkdir(join(root, 'run-00000001'))
    await writeFile(join(root, 'run-00000001', 'run.json'), JSON.stringify({ id: 'run-00000001', status: 'running', createdAt: '2026' }))
    const { data } = (await (await app.request('/api/runs')).json()) as { data: Run[] }
    expect(data[0]).toMatchObject({ status: 'failed', error: 'The server restarted during this run' })
  })
})

describe('loadConfig', () => {
  it('falls back to the offline demo without keys', () => expect(loadConfig({ REACTOR_API_KEY: '' })).toMatchObject({ SIMULATOR: 'mock', AGENTS: 'mock' }))
  it('goes live as soon as keys exist', () =>
    expect(loadConfig({ REACTOR_API_KEY: 'a', ANTHROPIC_API_KEY: 'b' })).toMatchObject({ SIMULATOR: 'reactor', AGENTS: 'claude', REACTOR_MODEL: 'reactor/fast-pan2' }))
  it('never lets scripted agents judge real clips by accident', () => {
    expect(() => loadConfig({ REACTOR_API_KEY: 'a' })).toThrow(/ANTHROPIC_API_KEY/)
    expect(loadConfig({ REACTOR_API_KEY: 'a', AGENTS: 'mock' }).AGENTS).toBe('mock')
    expect(loadConfig({ REACTOR_API_KEY: 'a', AGENTS: 'subscription' }).AGENTS).toBe('subscription')
  })
  it('rejects a key with a line break without printing it', () => {
    expect(() => loadConfig({ REACTOR_API_KEY: 'rk_a\nb' })).toThrow(/REACTOR_API_KEY/)
    expect(() => loadConfig({ REACTOR_API_KEY: 'rk_a\nb' })).not.toThrow(/rk_a/)
  })
  it('explains bad settings', () => {
    expect(() => loadConfig({ CLIP_SECONDS: '7.5' })).toThrow(/CLIP_SECONDS/)
    expect(() => loadConfig({ SIMULATOR: 'reactor' })).toThrow(/REACTOR_API_KEY/)
  })
})
