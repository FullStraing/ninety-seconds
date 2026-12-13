import { copyFile, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CLIP_KEYS } from '../src/engine/types.ts'
import { createFilm } from '../src/video/fastpan.ts'
import type { Shot } from '../src/video/fastpan.ts'
import { buildExitPrompt, buildPrompt, WORLD_RULES } from '../src/video/promptBuilder.ts'
import { ROOM_TEXT, ROOMS } from '../src/video/scenes.ts'
import type { SimulationRequest } from '../src/video/types.ts'

const base = { smokeLevel: 1, seconds: 5 } as const

describe('buildPrompt', () => {
  it('repeats the world rules and the place of the fire in every prompt', () => {
    for (const room of ROOMS) for (const clip of CLIP_KEYS) {
      const prompt = buildPrompt({ ...base, clip, room })
      expect(prompt).toContain(WORLD_RULES)
      expect(prompt).toContain(ROOM_TEXT[room].fire)
    }
  })
  it('names the kitchen only where it can be seen, because FastPAN2 draws what it reads', () => {
    for (const room of ['bedroom', 'bathroom', 'balcony'] as const) expect(JSON.stringify(ROOM_TEXT[room])).not.toMatch(/kitchen|stove/i)
  })
  it('shows the player\'s move first, then the outcome the engine chose, without gaps', () => {
    const { events } = JSON.parse(buildPrompt({ ...base, clip: 'blocked_door', room: 'hallway', attempt: 'The player kicks the door.', complication: 'The lights go out.' }))
    expect(events[0]).toMatchObject({ time_range_sec: '0 to 2', event_description: 'The person kicks the door.' })
    expect(events[1].time_range_sec).toBe('2 to 5')
    expect(events[1].event_description).toMatch(/stops far from the flames.*Meanwhile: The lights go out\./)
  })
  it('strips markup, and stays well under the 1,536-token limit', () => {
    const long = buildPrompt({ ...base, clip: 'break_window', room: 'bedroom', attempt: `<|Subject2|> ${'x'.repeat(300)}`, complication: 'y'.repeat(300) })
    expect(long).not.toContain('Subject2|>')
    expect(long.length).toBeLessThan(1536 * 3)
  })
  it('lets the person leave a room in a believable way', () => {
    expect(buildExitPrompt('bedroom', 'balcony', 1, 5)).toContain('climbs out through it')
    expect(buildExitPrompt('bedroom', 'hallway', 1, 5)).toContain('walks toward the camera')
    expect(buildExitPrompt('hallway', 'bedroom', 1, 5)).toContain('away from the flames')
  })
})

describe('createFilm', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined) })
  const lastSeen = new Uint8Array([7])
  const shot = (path: string, extra: Partial<Shot> = {}): Shot =>
    ({ clip: 'wait', room: 'bedroom', seed: 1, smokeLevel: 1, windowOpen: false, view: { room: 'bedroom', frames: { bedroom: lastSeen } }, path, ...extra })

  async function setup(simulate?: () => Promise<Uint8Array>, timeoutMs = 5000) {
    const root = await mkdtemp(join(tmpdir(), 'ninety-'))
    await copyFile('public/clips/wait.mp4', join(root, 'sample.mp4'))
    const sample = new Uint8Array(await readFile(join(root, 'sample.mp4')))
    const camera = vi.fn(async (_request: SimulationRequest) => (simulate ? simulate() : sample))
    const film = createFilm({ simulator: { name: 'm', simulate: camera }, framesDir: 'public/frames', clipsDir: 'public/clips', seconds: 5, timeoutMs })
    return { camera, film, path: join(root, 'clips', 'a.mp4'), sample }
  }

  it('starts from the last frame the player saw, and hands on the new one', async () => {
    const { film, camera, path } = await setup()
    const result = await film(shot(path))
    expect(result).toMatchObject({ source: 'live', path, view: { room: 'bedroom' } })
    expect(camera.mock.calls[0]?.[0].image?.bytes).toBe(lastSeen)
    expect(result.view.frames.bedroom?.length).toBeGreaterThan(1000)
  })
  it('films the walk out of the old room before the new one', async () => {
    const { film, camera, path, sample } = await setup()
    const { view } = await film(shot(path, { room: 'bathroom', clip: 'wet_towel' }))
    expect(camera).toHaveBeenCalledTimes(2)
    const exit = camera.mock.calls.map(([request]) => request).find(({ prompt }) => prompt.includes('walks toward the camera'))
    expect(exit?.image?.bytes).toBe(lastSeen)
    expect((await readFile(path)).length).toBeGreaterThan(sample.length * 1.5)
    expect(view.frames.bedroom).toBe(lastSeen) // the bedroom is remembered for the way back
  })
  it('shows the stored clip when FastPAN2 fails, is slow or is not set up, and goes on from its end', async () => {
    const failed = await setup(async () => { throw new Error('blocked') })
    const result = await failed.film(shot(failed.path))
    expect(result).toMatchObject({ source: 'fallback', path: 'public/clips/wait.mp4' })
    expect(result.view.frames.bedroom?.length).toBeGreaterThan(1000)
    const slow = await setup(() => new Promise(() => undefined), 20)
    expect((await slow.film(shot(slow.path))).source).toBe('fallback')
    const off = createFilm({ simulator: null, framesDir: '', clipsDir: 'public/clips', seconds: 5, timeoutMs: 1 })
    expect((await off(shot(''))).source).toBe('fallback')
  })
})
