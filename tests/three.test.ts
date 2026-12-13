import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { candidatesFrom, STRATEGIES } from '../src/engine/strategies.ts'
import { debriefOffline } from '../src/engine/debrief.ts'
import { playTurn, START } from '../src/engine/state.ts'
import type { World } from '../src/engine/types.ts'
import { playMove, problemsOf, solve, startOf, threeFrom, wishesOf } from '../src/level/engine.ts'
import { createLevels } from '../src/level/service.ts'
import { kitchen } from '../src/level/stories/kitchen.ts'
import { yessf } from '../src/level/stories/yessf.ts'
import { createApp } from '../src/server/app.ts'
import { createGames } from '../src/server/game.ts'
import type { Game } from '../src/server/game.ts'
import type { Film } from '../src/video/fastpan.ts'

function setup(fails = false) {
  const film = vi.fn<Film>(async ({ clip, room, path }) => ({ source: fails ? 'fallback' : 'live', path: fails ? `public/clips/${clip}.mp4` : path, view: { room, frames: {} } }))
  const app = createApp(createGames({ ask: null, film, opening: async () => ({ room: 'bedroom', frames: {} }), fastModel: 'm', debriefModel: 'm', clipsDir: 'data/test' }))
  const post = async (path: string, body: unknown = {}) => {
    const response = await app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, data: ((await response.json()) as { data: Game }).data }
  }
  return { app, film, post, start: async () => (await post('/api/games')).data }
}
const numberOf = (game: Game, strategy: string): number => game.previews.find((seen) => seen.strategy === strategy)!.number

describe('the three candidates', () => {
  it('trades time for oxygen: fast is the quickest, safe keeps the most air', () => {
    const [fast, safe, creative] = candidatesFrom(START).map(({ result }) => result.world)
    expect(fast!.time_left_sec).toBeGreaterThan(creative!.time_left_sec)
    expect(creative!.time_left_sec).toBeGreaterThan(safe!.time_left_sec)
    expect(safe!.oxygen).toBeGreaterThan(creative!.oxygen)
    expect(creative!.oxygen).toBeGreaterThan(fast!.oxygen)
    expect(candidatesFrom(START).every(({ result }) => result.outcome === 'success')).toBe(true)
  })
  it('offers three different possible actions from every moment of every game it can lead to', () => {
    const seen = new Set<string>()
    let front: readonly World[] = [START]
    while (front.length > 0) {
      front = front.flatMap((world) => {
        const found = candidatesFrom(world)
        expect(found.map(({ strategy }) => strategy), JSON.stringify(world)).toEqual([...STRATEGIES])
        expect(new Set(found.map(({ action }) => action)).size).toBe(3)
        const others = (['call_rescue', 'go_front_door', 'wait', 'go_window'] as const).map((action) => playTurn(world, action))
        return [...found.map(({ result }) => result), ...others].filter(({ ending }) => ending === null).map(({ world: next }) => next)
      }).filter((world) => { const key = JSON.stringify(world); return !seen.has(key) && Boolean(seen.add(key)) })
    }
    expect(seen.size).toBeGreaterThan(50)
  })
})

describe('THREE FUTURES in the fire', () => {
  it('previews change nothing, the chosen one happens once with the same clip, and the button is gone', async () => {
    const { app, film, post, start } = setup()
    const { id, world } = await start()
    const { data: shown } = await post(`/api/games/${id}/three`)
    expect(shown).toMatchObject({ three: 'choosing', world, history: [] })
    expect(shown.previews.map(({ strategy }) => strategy)).toEqual([...STRATEGIES])
    expect((await post(`/api/games/${id}/discard`)).status).toBe(409) // one of them has to be lived
    const safe = numberOf(shown, 'safe')
    const { data: lived } = await post(`/api/games/${id}/commit`, { number: safe })
    expect(lived).toMatchObject({ three: 'used', world: { turn: 1 }, previews: [] })
    expect(lived.history).toHaveLength(1)
    expect(lived.world).toEqual(shown.previews.find(({ number }) => number === safe)!.after)
    expect(lived.futures.map(({ choice }) => choice)).toEqual(['unlived', 'unlived', 'taken'])
    await app.request(`/api/games/${id}/clips/1`)
    expect(film).toHaveBeenCalledTimes(3)
    expect((await post(`/api/games/${id}/three`)).status).toBe(409)
    for (const text of ['call 911', 'signal at the window with a lamp']) await post(`/api/games/${id}/futures`, { text }).then(() => post(`/api/games/${id}/commit`))
    const review = ((await (await app.request(`/api/games/${id}/debrief`)).json()) as { data: { three: unknown } }).data
    expect(review.three).toMatchObject({ seen: 3, lived: expect.stringContaining('Seal the gap'), note: expect.stringContaining('safest') })
  })
  it('never hangs when filming fails: the stored clips take over', async () => {
    const { app, post, start } = setup(true)
    const { id } = await start()
    await post(`/api/games/${id}/three`)
    for (const number of [1, 2, 3]) expect(await (await app.request(`/api/games/${id}/futures/${number}`)).json()).toMatchObject({ data: { source: 'fallback' } })
  })
  it('names the cost of a risky choice, and a choice that hurt', () => {
    const [fast] = candidatesFrom(START)
    const { world: after, outcome, line, clip } = fast!.result
    const record = { turn: 1, input: 'Smash', action: fast!.action, outcome, line, complication: null, clip, after }
    const future = { number: 1, at: 90, input: 'Smash', action: fast!.action, outcome, line, dangerous: false, choice: 'taken', strategy: 'fast', turn: 1 } as const
    expect(debriefOffline([record], 'rescued', [future]).three?.note).toMatch(/risky one and survived\. It cost you \d+%/)
    expect(debriefOffline([record], 'failed_smoke', [future]).three?.note).toBe('You saw all three futures and chose this one.')
    expect(debriefOffline([record], 'rescued', []).three).toBeNull()
  })
})

describe.each([['yessf', yessf, 4], ['kitchen', kitchen, 2]] as const)('the level %s', (name, story, photos) => {
  const usable = Array.from({ length: photos }, (_, index) => index + 1)
  it('can be won from each of its first three futures', () => {
    expect([...problemsOf(story, usable), ...wishesOf(story)]).toEqual([])
    const start = startOf(story)
    const found = threeFrom(story, start)
    expect(found.map(({ strategy }) => strategy)).toEqual([...STRATEGIES])
    for (const { move } of found) expect(solve(story, playMove(story, start, move).world), move.id).not.toBeNull()
    const [fast, safe] = found.map(({ move }) => playMove(story, start, move).world)
    expect(fast!.time).toBeGreaterThan(safe!.time)
    expect(safe!.gauge).toBeGreaterThan(fast!.gauge)
  })
  it('starts from its photos and shows three futures of the same moment', async () => {
    const clip = new Uint8Array(await readFile('public/clips/wait.mp4'))
    const simulate = vi.fn(async (_: { image?: { bytes: Uint8Array } }) => clip)
    const levels = createLevels({ ask: async () => { throw new Error('not needed') }, camera: { simulate } as never, authorModel: 'm', fastModel: 'm', clipsDir: 'data/test', seconds: 5, timeoutMs: 20_000, cueMs: 0 })
    const app = createApp(createGames({ ask: null, film: vi.fn(), opening: async () => ({ room: 'bedroom', frames: {} }), fastModel: 'm', debriefModel: 'm', clipsDir: 'data/test' }), levels)
    const post = async (path: string, body: unknown = {}) => app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const { data } = (await (await post(`/api/examples/${name}`)).json()) as { data: { id: string } }
    expect((await app.request(`/api/levels/${data.id}/photos/${story.places[0]!.id}`)).headers.get('Content-Type')).toBe('image/jpeg')
    expect(await (await post(`/api/levels/${data.id}/three`)).json()).toMatchObject({ data: { game: { three: 'choosing', world: { turn: 0, time: 90 }, previews: [{ strategy: 'fast' }, { strategy: 'safe' }, { strategy: 'creative' }] } } })
    expect((await app.request(`/api/levels/${data.id}/now?turn=0`)).headers.get('Content-Type')).toBe('image/jpeg')
    expect((await post(`/api/levels/${data.id}/discard`)).status).toBe(409)
    await levels.futureClip(data.id, 3)
    const { game } = ((await (await post(`/api/levels/${data.id}/commit`, { number: 2 })).json()) as { data: { game: { three: string; world: { turn: number }; futures: { choice: string }[] } } }).data
    expect(game).toMatchObject({ three: 'used', world: { turn: 1 } })
    expect(game.futures.map(({ choice }) => choice)).toEqual(['unlived', 'unlived', 'taken'])
    expect((await post(`/api/levels/${data.id}/three`)).status).toBe(409)
    expect((await post('/api/examples/constructor')).status).toBe(404)
  })
})
