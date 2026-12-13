import { access, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { playMove, startOf } from '../src/level/engine.ts'
import { matchMove } from '../src/level/match.ts'
import { createLevels } from '../src/level/service.ts'
import { kitchen } from '../src/level/stories/kitchen.ts'
import { yessf } from '../src/level/stories/yessf.ts'
import { sceneFor, tapeOf } from '../src/level/tapes.ts'

const photo = new Uint8Array([0xff, 0xd8, 0xff])
async function setup() {
  const ask = vi.fn(async () => { throw new Error('no network') })
  const simulate = vi.fn(async () => { throw new Error('no camera') })
  const levels = createLevels({ ask: ask as never, camera: { name: 'm', simulate } as never, authorModel: 'm', fastModel: 'm', clipsDir: await mkdtemp(join(tmpdir(), 'tape-')), seconds: 5, timeoutMs: 5000, cueMs: 0 })
  return { ask, simulate, levels }
}
const STORIES = { yessf, kitchen } as const
/** What the presenter types after each first choice. */
const SCRIPT = {
  yessf: {
    fast: ['go low through the lounge', 'follow the clean air to the cafe', 'leave by the back door'],
    safe: ['follow the clean air to the cafe', 'find the door release behind the counter', 'leave by the back door'],
    creative: ['take the short way to the cafe', 'find the door release behind the counter', 'leave by the back door'],
  },
  kitchen: {
    fast: ['go out to the corridor', 'pull the red fire alarm', 'leave by the exit door'],
    safe: ['go out to the corridor', 'pull the red fire alarm', 'leave by the exit door'],
    creative: ['go out to the corridor', 'pull the red fire alarm', 'leave by the exit door'],
  },
} as const

describe.each(['yessf', 'kitchen'] as const)('the stored films of %s', (name) => {
  const story = STORIES[name]
  it('are all on disk, and each shows a move the story knows', async () => {
    const tape = tapeOf(story)!
    await Promise.all(tape.scenes.map(({ file }) => access(`${tape.dir}/${file}.mp4`)))
    expect(tape.scenes.every(({ move }) => move === null || story.moves.some(({ id }) => id === move))).toBe(true)
  })
  it.each(['fast', 'safe', 'creative'] as const)('lead from the %s future to the exit without Claude or a camera', async (strategy) => {
    const { ask, simulate, levels } = await setup()
    const { id, game } = levels.start(story, story.places.map(() => photo))
    expect(game).toMatchObject({ recorded: true })
    expect((await levels.clip(id, 0)).path).toMatch(/open\.mp4$/)
    const shown = levels.foresee(id).game!
    expect(shown.previews.every(({ seen }) => seen)).toBe(true)
    const clips = await Promise.all(shown.previews.map(({ number }) => levels.futureClip(id, number)))
    expect(new Set(clips.map(({ path }) => path)).size).toBe(3)
    levels.commit(id, shown.previews.find((seen) => seen.strategy === strategy)!.number)
    for (const text of SCRIPT[name][strategy]) {
      const next = (await levels.preview(id, text)).game!.previews[0]!
      expect((await levels.futureClip(id, next.number)).path, text).toMatch(/^public\/demo\//)
      levels.commit(id)
    }
    expect(levels.summary(id).game!.ending).toBe('won')
    expect(ask).not.toHaveBeenCalled()
    expect(simulate).not.toHaveBeenCalled()
  })
})

describe('anything else', () => {
  it('has no stored film, so it is filmed live', () => {
    const tape = tapeOf(yessf)
    expect(sceneFor(tape, 'find_plan', [])).toBeNull()
    expect(sceneFor(tape, 'leave_back', ['crawl_lounge'])).toBeNull()
    expect(sceneFor(null, null, [])).toBeNull()
    expect(tapeOf({ ...yessf })).toBeNull()
  })
  it('goes to Claude when the words do not clearly name one move', () => {
    const world = startOf(yessf)
    expect(matchMove('Crawl low to the lounge!', yessf, world)?.id).toBe('crawl_lounge')
    expect(matchMove('call my mum', yessf, world)).toBeNull()
    expect(matchMove("don't run for the main exit", yessf, world)).toBeNull()
    expect(matchMove('leave by the back door', yessf, playMove(yessf, world, yessf.moves[0]!).world)).toBeNull()
  })
})
