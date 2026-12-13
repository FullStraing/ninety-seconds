import { describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../src/config.ts'
import { createApp } from '../src/server/app.ts'
import { createGames } from '../src/server/game.ts'
import type { Game } from '../src/server/game.ts'
import type { Film } from '../src/video/fastpan.ts'

function setup() {
  let count = 0
  const film = vi.fn<Film>(async ({ clip, room }) => ({ source: 'fallback', path: `public/clips/${clip}.mp4`, view: { room, frames: { [room]: new Uint8Array([count += 1]) } } }))
  const app = createApp(createGames({ ask: null, film, opening: async () => ({ room: 'bedroom', frames: {} }), fastModel: 'm', debriefModel: 'm', clipsDir: 'data/test' }))
  const post = (path: string, body: unknown, type = 'application/json') => app.request(path, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) })
  const start = async () => ((await (await post('/api/games', {})).json()) as { data: Game }).data
  const turn = (id: string, text: string) => post(`/api/games/${id}/turns`, { text })
  const dataOf = async (response: Response) => ((await response.json()) as { data: never }).data
  return { app, film, post, start, turn, dataOf }
}

describe('a game over HTTP', () => {
  it('plays from start to debrief', async () => {
    const { app, film, start, turn, dataOf } = setup()
    const { id } = await start()
    for (const text of ['call 911', 'smash the window with a chair', 'climb out of the window']) expect((await turn(id, text)).status).toBe(200)
    const last: Game = await dataOf(await turn(id, 'wait for the ladder'))
    expect(last).toMatchObject({ ending: 'escaped_window', world: { location: 'outside' } })
    expect(last.history).toHaveLength(4)
    expect(film.mock.calls.map(([shot]) => shot.room)).toEqual(['bedroom', 'bedroom', 'balcony', 'balcony'])
    expect(await dataOf(await app.request(`/api/games/${id}/debrief`))).toMatchObject({ score: expect.any(Number), score_parts: expect.arrayContaining([expect.objectContaining({ label: 'Got out alive', points: 40 })]) })
    expect((await turn(id, 'again')).status).toBe(409)
  })
  it('starts every clip from what the player saw last', async () => {
    const { film, start, turn } = setup()
    const { id } = await start()
    for (const text of ['call 911', 'crawl']) await turn(id, text)
    await vi.waitFor(() => expect(film).toHaveBeenCalledTimes(2))
    expect(film.mock.calls[1]?.[0].view).toEqual({ room: 'bedroom', frames: { bedroom: new Uint8Array([1]) } })
  })
  it('refuses a jump without taking a turn', async () => {
    const { film, start, turn } = setup()
    const { id } = await start()
    const refused = await turn(id, 'jump out of the window')
    expect(refused.status).toBe(422)
    expect(await refused.json()).toMatchObject({ error: expect.stringContaining('fifth floor') })
    expect(film).not.toHaveBeenCalled()
    expect((await turn(id, 'call 911')).status).toBe(200)
  })
  it('says "Already done" without taking a turn', async () => {
    const { film, start, turn, dataOf } = setup()
    const { id } = await start()
    await turn(id, 'call 911')
    const again = await turn(id, 'call the firefighters')
    expect(again.status).toBe(422)
    expect(await again.json()).toMatchObject({ error: expect.stringMatching(/^Already done/) })
    expect(film).toHaveBeenCalledTimes(1)
    expect(await dataOf(await turn(id, 'go to the bathroom and wet a towel'))).toMatchObject({ world: { turn: 2, location: 'bathroom' } })
  })
  it('serves the stored clip when there is no live one', async () => {
    const { app, start, turn, dataOf } = setup()
    const { id } = await start()
    await turn(id, 'wait')
    const clip: { source: string; url: string } = await dataOf(await app.request(`/api/games/${id}/clips/1`))
    expect(clip.source).toBe('fallback')
    const video = await app.request(clip.url, { headers: { Range: 'bytes=0-99' } })
    expect(video.status).toBe(206)
    const poster = await app.request(clip.url.replace('/video', '/poster'))
    expect(poster.headers.get('Content-Type')).toBe('image/jpeg')
    expect((await poster.arrayBuffer()).byteLength).toBeGreaterThan(1000)
  })
  it('refuses empty, long and non-JSON input, unknown games and early debriefs', async () => {
    const { app, post, start, turn } = setup()
    const { id } = await start()
    expect((await turn(id, '   ')).status).toBe(400)
    expect((await turn(id, 'x'.repeat(201))).status).toBe(400)
    expect((await post(`/api/games/${id}/turns`, { text: 'wait' }, 'text/plain')).status).toBe(415)
    expect((await turn('nope', 'wait')).status).toBe(404)
    expect((await app.request(`/api/games/${id}/clips/9`)).status).toBe(404)
    expect((await app.request(`/api/games/${id}/debrief`)).status).toBe(409)
  })
  it('plays one move at a time', async () => {
    const { start, turn } = setup()
    const { id } = await start()
    const statuses = (await Promise.all([turn(id, 'wait'), turn(id, 'wait')])).map(({ status }) => status).sort()
    expect(statuses).toEqual([200, 409])
  })
})

describe('loadConfig', () => {
  it('works with no keys at all', () => expect(loadConfig({})).toMatchObject({ LLM: 'offline', CLIP_TIMEOUT_SECONDS: 90 }))
  it('uses an API key when there is one', () => expect(loadConfig({ ANTHROPIC_API_KEY: 'a' }).LLM).toBe('api'))
  it('explains bad settings without printing keys', () => {
    expect(() => loadConfig({ LLM: 'api' })).toThrow(/ANTHROPIC_API_KEY/)
    expect(() => loadConfig({ REACTOR_API_KEY: 'rk_a\nb' })).toThrow(/REACTOR_API_KEY/)
    expect(() => loadConfig({ REACTOR_API_KEY: 'rk_a\nb' })).not.toThrow(/rk_a/)
  })
})
