import { readFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writeStory } from '../src/level/author.ts'
import { freeAnswer, playMove, problemsOf, solve, startOf } from '../src/level/engine.ts'
import { createLevels } from '../src/level/service.ts'
import type { LevelSummary } from '../src/level/service.ts'
import type { Move, Story } from '../src/level/types.ts'
import type { Ask } from '../src/llm/types.ts'
import { createApp } from '../src/server/app.ts'
import { createGames } from '../src/server/game.ts'
import type { SimulationRequest } from '../src/video/types.ts'

const move = (id: string, place: string, needs: string[] = [], moves_to: string | null = null, cost = 0): Move =>
  ({ id, strategy: id === 'pull_door' ? 'fast' : id === 'shout' ? 'creative' : 'safe', headline: `Do ${id}`, delay: 0, unlocks: null, arrives: null, does: `do ${id}`, place, needs, moves_to, cost, stops_danger: id === 'flip_breaker', success: `${id} works.`, blocked: `${id} is blocked.`, way: 'walks to the wall', attempt: `tries ${id}`, shows: `finishes ${id}`, shows_blocked: `fails ${id}` })
const story: Story = {
  title: 'Dark Desk', premise: 'The power fails.', intro: ['The power fails.'], goal: 'Get out.', gauge: 'BATTERY',
  danger_at: 'hall', danger_starts: 'The lamp bursts in sparks', danger_grows: 'The sparks spread', danger_goes_on: 'sparks keep falling from the lamp',
  places: [
    { id: 'hall', photo: 1, name: 'Hall', air: null, look: 'A hall.' },
    { id: 'kitchen', photo: 3, name: 'Kitchen', air: null, look: 'A kitchen.' },
  ],
  moves: [move('to_kitchen', 'hall', [], 'kitchen'), move('to_hall', 'kitchen', [], 'hall'), move('flip_breaker', 'kitchen'), move('open_door', 'hall', ['flip_breaker']), move('pull_door', 'hall', [], null, 20), move('shout', 'hall')],
  win: ['open_door'], win_line: 'You are out.', lose_line: 'The light dies.', win_shows: 'walks out', lose_shows: 'sits down in the dark',
}
const at = (id: string): Move => story.moves.find((found) => found.id === id)!
const photo = new Uint8Array(await readFile('public/frames/bedroom.jpg'))

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined) })
afterEach(() => { vi.restoreAllMocks() })

describe('the rules of a level', () => {
  it('finds the shortest way to win', () => {
    expect(solve(story)?.map(({ id }) => id)).toEqual(['to_kitchen', 'flip_breaker', 'to_hall', 'open_door'])
    expect(problemsOf(story, [1, 2, 3])).toEqual([])
  })
  it('blocks a move until its cause is there, and asks to walk first without taking a turn', () => {
    expect(playMove(story, startOf(story), at('open_door'))).toMatchObject({ worked: false, line: 'open_door is blocked.', ending: null })
    expect(freeAnswer(story, startOf(story), at('flip_breaker'))).toMatch(/Kitchen/)
    expect(freeAnswer(story, { ...startOf(story), done: ['shout'] }, at('shout'))).toMatch(/^Already done/)
  })
  it('lets the player walk the same way twice', () => {
    expect(freeAnswer(story, { ...startOf(story), done: ['to_kitchen'] }, at('to_kitchen'))).toBeNull()
  })
  it('loses when the time or the gauge is gone, and tells only that', () => {
    const last = Array.from({ length: 6 }).reduce<ReturnType<typeof playMove>>((turn) => playMove(story, turn.world, null), { world: startOf(story), worked: false, line: '', ending: null })
    expect(last).toMatchObject({ ending: 'lost', line: 'The light dies.', world: { time: 0 } })
    expect(playMove(story, { ...startOf(story), gauge: 20 }, at('pull_door'))).toMatchObject({ ending: 'lost', world: { gauge: 0 } })
  })
  it('names what makes a story unplayable', () => {
    expect(problemsOf({ ...story, win: ['nothing'] }, [1, 3])[0]).toMatch(/Unknown move/)
    expect(problemsOf({ ...story, win: ['pull_door'] }, [1, 3])[0]).toMatch(/one place|1 turns/)
    expect(problemsOf(story, [1, 2])[0]).toMatch(/photo/)
    expect(problemsOf({ ...story, gauge: 'Time' }, [1, 3])[0]).toMatch(/gauge/)
    expect(problemsOf({ ...story, danger_at: 'roof' }, [1, 3])[0]).toMatch(/danger_at/)
    const loop = { ...story, moves: story.moves.map((found) => (found.id === 'flip_breaker' ? { ...found, needs: ['open_door'] } : found)) }
    expect(problemsOf(loop, [1, 3])[0]).toMatch(/cannot be won/)
  })
})

describe('writeStory', () => {
  const answers = (...values: unknown[]): Ask => async ({ schema }) => schema.parse(values.length > 1 ? values.shift() : values[0])
  it('sends an unwinnable story back once', async () => {
    const bad = { people_in: [], unusable: [], story: { ...story, win: ['nothing'] } }
    expect((await writeStory([photo, photo, photo], '', answers(bad, { people_in: [2], unusable: [], story }), 'm')).title).toBe('Dark Desk')
    await expect(writeStory([photo, photo, photo], '', answers(bad), 'm')).rejects.toThrow(/can be won/)
  })
  it('never uses a photo with people in it', async () => {
    await expect(writeStory([photo], '', answers({ people_in: [1], unusable: [], story: null }), 'm')).rejects.toThrow(/people in photo 1/)
    await expect(writeStory([photo, photo, photo], '', answers({ people_in: [3], unusable: [], story }), 'm')).rejects.toThrow(/can be won/)
  })
})

describe('a level over HTTP', () => {
  async function setup(fails = false) {
    const sample = new Uint8Array(await readFile('public/clips/wait.mp4'))
    const simulate = vi.fn(async (_request: SimulationRequest) => { if (fails) throw new Error('no camera'); return sample })
    const ask: Ask = async ({ schema, text }) => {
      const typed = /Player text: "(.*)"/.exec(text)?.[1]
      return schema.parse(typed === undefined ? { people_in: [], unusable: [], story } : { move: typed, refuse: typed === 'fly', attempt: 'reaches out' })
    }
    const levels = createLevels({ ask, camera: { name: 'm', simulate }, authorModel: 'm', fastModel: 'm', clipsDir: await mkdtemp(join(tmpdir(), 'level-')), seconds: 5, timeoutMs: 5000 })
    const games = createGames({ ask: null, film: async () => { throw new Error('unused') }, opening: async () => ({ room: 'bedroom', frames: {} }), fastModel: '', clipsDir: '' })
    const app = createApp(games, levels)
    const post = (path: string, body: unknown) => app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const read = async (id: string) => ((await (await app.request(`/api/levels/${id}`)).json()) as { data: LevelSummary }).data
    const build = async () => {
      const { data } = (await (await post('/api/levels', { photos: Array(3).fill(Buffer.from(photo).toString('base64')) })).json()) as { data: LevelSummary }
      await vi.waitFor(async () => expect((await read(data.id)).state).toBe('ready'))
      return data.id
    }
    /** SEE THE FUTURE, then DO IT. Answers with the first failure. */
    const turn = async (id: string, text: string) => {
      const seen = await post(`/api/levels/${id}/futures`, { text })
      return seen.ok ? post(`/api/levels/${id}/commit`, {}) : seen
    }
    return { app, post, build, read, simulate, turn }
  }
  it('starts from the photo, hides the solution and plays to the win', async () => {
    const { app, build, read, simulate, turn } = await setup()
    const id = await build()
    expect(JSON.stringify(await read(id))).not.toContain('flip_breaker')
    await app.request(`/api/levels/${id}/clips/0`)
    expect(simulate.mock.calls[0]?.[0].image?.bytes).toEqual(photo)
    expect((await turn(id, 'fly')).status).toBe(422)
    for (const text of ['to_kitchen', 'flip_breaker', 'to_hall', 'open_door']) expect((await turn(id, text)).status).toBe(200)
    expect((await read(id)).game).toMatchObject({ ending: 'won', solution: ['Do to_kitchen', 'Do flip_breaker', 'Do to_hall', 'Do open_door'] })
    expect(await (await app.request(`/api/levels/${id}/clips/4`)).json()).toMatchObject({ data: { url: `/api/levels/${id}/clips/4/video` } })
    expect((await turn(id, 'shout')).status).toBe(409)
  })
  it('shows a future from the present frame, and lets the player turn it down for 5 seconds', async () => {
    const { app, post, build, read, simulate, turn } = await setup()
    const id = await build()
    await app.request(`/api/levels/${id}/clips/0`)
    const seen = ((await (await post(`/api/levels/${id}/futures`, { text: 'pull_door' })).json()) as { data: LevelSummary }).data.game
    expect(seen).toMatchObject({ world: { turn: 0, time: 90, gauge: 100 }, previews: [{ number: 1, worked: true, after: { turn: 1, gauge: 72 } }] })
    expect(await (await app.request(`/api/levels/${id}/futures/1`)).json()).toMatchObject({ data: { url: `/api/levels/${id}/futures/1/video` } })
    expect((await post(`/api/levels/${id}/futures`, { text: 'shout' })).status).toBe(409)
    const back = ((await (await post(`/api/levels/${id}/discard`, {})).json()) as { data: LevelSummary }).data.game
    expect(back).toMatchObject({ previews: [], history: [], world: { turn: 0, time: 85, gauge: 100 }, futures: [{ choice: 'discarded', at: 90 }] })
    expect((await turn(id, 'something odd')).status).toBe(422) // not possible here: free, and nothing is filmed
    await turn(id, 'pull_door')
    await app.request(`/api/levels/${id}/clips/1`)
    expect(simulate).toHaveBeenCalledTimes(3) // the opening, the future turned down and the one taken: nothing filmed twice
    expect(simulate.mock.calls[2]?.[0].image?.bytes).toEqual(simulate.mock.calls[1]?.[0].image?.bytes) // both futures start from the same frame
    expect((await read(id)).game).toMatchObject({ world: { turn: 1 }, futures: [{ choice: 'discarded' }, { choice: 'taken', turn: 1 }] })
  })
  it('films the danger as an event until a move stops it', async () => {
    const { app, build, simulate, turn } = await setup()
    const id = await build()
    for (const text of ['pull_door', 'to_kitchen', 'flip_breaker', 'to_hall']) await turn(id, text)
    await app.request(`/api/levels/${id}/clips/4`)
    const prompts = simulate.mock.calls.map(([{ prompt }]) => prompt)
    expect(prompts[0]).toContain('The lamp bursts in sparks.')
    expect(prompts[1]).toContain('sparks keep falling')
    expect(prompts.filter((prompt) => prompt.includes('A hall.')).at(-1)).not.toContain('sparks')
  })
  it('goes on without a clip when the camera fails', async () => {
    const { app, build, turn } = await setup(true)
    const id = await build()
    expect((await turn(id, 'pull_door')).status).toBe(200)
    expect(await (await app.request(`/api/levels/${id}/clips/1`)).json()).toMatchObject({ data: { url: null } })
  })
  it('films several futures side by side from the same frame, and reports a refused one alone', async () => {
    const { app, post, build, read, simulate } = await setup()
    const id = await build()
    await app.request(`/api/levels/${id}/clips/0`)
    const answer = await post(`/api/levels/${id}/futures`, { texts: ['pull_door', 'fly', 'shout', ''] })
    expect(answer.status).toBe(200)
    const seen = ((await answer.json()) as { data: LevelSummary }).data.game
    expect(seen).toMatchObject({
      world: { turn: 0, time: 90 },
      previews: [{ number: 1, input: 'pull_door', after: { gauge: 72 } }, { number: 2, input: 'shout', after: { gauge: 92 } }],
      refused: [{ input: 'fly', error: expect.stringContaining('could not') }],
    })
    for (const number of [1, 2]) expect(await (await app.request(`/api/levels/${id}/futures/${number}`)).json()).toMatchObject({ data: { url: `/api/levels/${id}/futures/${number}/video` } })
    expect(simulate).toHaveBeenCalledTimes(3) // the opening and two futures: the refused one is not filmed
    expect(simulate.mock.calls[2]?.[0].image?.bytes).toEqual(simulate.mock.calls[1]?.[0].image?.bytes)
    expect((await post(`/api/levels/${id}/commit`, {})).status).toBe(409) // which one?
    expect((await post(`/api/levels/${id}/commit`, { number: 7 })).status).toBe(404)
    expect((await post(`/api/levels/${id}/commit`, { number: 2 })).status).toBe(200)
    await app.request(`/api/levels/${id}/clips/1`)
    expect(simulate).toHaveBeenCalledTimes(3) // DO IT films nothing again
    expect((await read(id)).game).toMatchObject({
      previews: [], refused: [], world: { turn: 1, gauge: 92, done: ['shout'] },
      futures: [{ number: 1, choice: 'discarded', dangerous: false, turn: null }, { number: 2, choice: 'taken', turn: 1 }],
    })
    expect(await (await app.request(`/api/levels/${id}/clips/1`)).json()).toMatchObject({ data: { url: `/api/levels/${id}/clips/1/video` } })
  })
  it('turns down every future for 5 seconds once, and refuses when no option is left', async () => {
    const { post, build, read } = await setup()
    const id = await build()
    expect((await post(`/api/levels/${id}/futures`, { texts: ['fly', 'fly'] })).status).toBe(422)
    expect((await post(`/api/levels/${id}/futures`, { texts: ['a', 'b', 'c', 'd'] })).status).toBe(400)
    const twice = ((await (await post(`/api/levels/${id}/futures`, { texts: ['shout', 'shout'] })).json()) as { data: LevelSummary }).data.game
    expect(twice).toMatchObject({ previews: [{ input: 'shout' }], refused: [{ input: 'shout', error: expect.stringMatching(/^Same future/) }] })
    await post(`/api/levels/${id}/discard`, {})
    await post(`/api/levels/${id}/futures`, { texts: ['pull_door', 'shout', 'to_kitchen'] })
    expect((await (await post(`/api/levels/${id}/discard`, {})).json()) as { data: LevelSummary }).toMatchObject({ data: { game: { previews: [], world: { turn: 0, time: 80 } } } })
    expect((await read(id)).game?.futures.map(({ number, choice }) => [number, choice])).toEqual([[1, 'discarded'], [2, 'discarded'], [3, 'discarded'], [4, 'discarded']])
  })
  it('refuses files that are not photos', async () => {
    const { app, post } = await setup()
    expect((await post('/api/levels', { photos: [] })).status).toBe(400)
    expect((await post('/api/levels', { photos: [Buffer.from('<html>').toString('base64')] })).status).toBe(400)
    expect((await app.request('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: 'nope' })).status).toBe(422)
  })
})
