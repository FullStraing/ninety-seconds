import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { playTurn, START } from '../src/engine/state.ts'
import { ACTIONS, CLIP_KEYS } from '../src/engine/types.ts'
import { createFilm } from '../src/video/fastpan.ts'
import { buildPrompt, FIXED_WORLD_FACTS } from '../src/video/promptBuilder.ts'
import { SCENE_TEXT, SCENES, sceneFor } from '../src/video/scenes.ts'

describe('buildPrompt', () => {
  it('puts the fixed world facts into every prompt word for word', () => {
    for (const clip of CLIP_KEYS) expect(buildPrompt({ clip, scene: 'bedroom', seconds: 5 })).toContain(FIXED_WORLD_FACTS)
  })
  it('shows the player\'s move first, then the outcome the engine chose, without gaps', () => {
    const { events } = JSON.parse(buildPrompt({ clip: 'blocked_door', scene: 'hallway', attempt: 'The player kicks the door.', seconds: 5 }))
    expect(events[0]).toMatchObject({ time_range_sec: '0 to 2', event_description: 'The person kicks the door.' })
    expect(events[1].time_range_sec).toBe('2 to 5')
    expect(events[1].event_description).toContain('front door stays shut')
  })
  it('adds the complication and falls back to the standard move', () => {
    const { events } = JSON.parse(buildPrompt({ clip: 'wait', scene: 'bedroom', attempt: '', complication: 'The lights go out.', seconds: 5 }))
    expect(events[0].event_description).toBe('The person stands still and looks around.')
    expect(events[1].event_description).toContain('Meanwhile: The lights go out.')
  })
  it('strips markup that could break the caption', () => {
    expect(buildPrompt({ clip: 'wait', scene: 'bedroom', attempt: 'waves <|Subject2|> at\nyou', seconds: 5 })).not.toContain('Subject2|>')
  })
  it('stays well under the 1,536-token limit', () => {
    const longest = Math.max(...SCENES.flatMap((scene) => CLIP_KEYS.map((clip) => buildPrompt({ clip, scene, attempt: 'x'.repeat(300), complication: 'y'.repeat(300), seconds: 5 }).length)))
    expect(longest).toBeLessThan(1536 * 3)
  })
  it('has a scene for every possible first move', () => {
    for (const action of ACTIONS) {
      const { clip, world } = playTurn(START, action)
      expect(SCENE_TEXT[sceneFor(clip, world)]).toBeTruthy()
    }
  })
})

describe('createFilm', () => {
  async function setup(simulate: () => Promise<Uint8Array>, timeoutMs = 1000) {
    const root = await mkdtemp(join(tmpdir(), 'ninety-'))
    await writeFile(join(root, 'bedroom.jpg'), 'still')
    const camera = vi.fn(simulate)
    const path = join(root, 'clips', 'a.mp4')
    const film = createFilm({ simulator: { name: 'm', simulate: camera }, framesDir: root, seconds: 5, timeoutMs })
    return { camera, path, shoot: () => film({ clip: 'wait', scene: 'bedroom', seed: 1, path }) }
  }
  it('saves the live clip, started from the still of that room', async () => {
    const { shoot, path, camera } = await setup(async () => new Uint8Array([1, 2]))
    expect(await shoot()).toBe('live')
    expect(await readFile(path)).toHaveLength(2)
    expect(camera.mock.calls[0]).toMatchObject([{ image: { mime: 'image/jpeg' }, seconds: 5 }])
  })
  it('falls back when FastPAN2 fails, takes too long or is not set up', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(await (await setup(async () => { throw new Error('blocked') })).shoot()).toBe('fallback')
    expect(await (await setup(() => new Promise(() => undefined), 20)).shoot()).toBe('fallback')
    expect(await createFilm({ simulator: null, framesDir: '', seconds: 5, timeoutMs: 1 })({ clip: 'wait', scene: 'bedroom', seed: 1, path: '' })).toBe('fallback')
  })
})
