import { describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../src/config.ts'
import { createApp } from '../src/server/app.ts'
import { createGames } from '../src/server/game.ts'
import type { Game } from '../src/server/game.ts'
import type { Film } from '../src/video/fastpan.ts'

function setup() {
  const film = vi.fn<Film>(async () => 'fallback')
  const app = createApp(createGames({ ask: null, film, fastModel: 'm', debriefModel: 'm', clipsDir: 'data/test' }))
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
    expect(film.mock.calls.map(([shot]) => shot.scene)).toEqual(['bedroom', 'window', 'window_open', 'ladder'])
    expect(await dataOf(await app.request(`/api/games/${id}/debrief`))).toMatchObject({ score: 90 })
    expect((await turn(id, 'again')).status).toBe(409)
  })
  it('serves the stored clip when there is no live one', async () => {
    const { app, start, turn, dataOf } = setup()
    const { id } = await start()
    await turn(id, 'wait')
    const clip: { source: string; url: string } = await dataOf(await app.request(`/api/games/${id}/clips/1`))
    expect(clip.source).toBe('fallback')
    const video = await app.request(clip.url, { headers: { Range: 'bytes=0-99' } })
    expect(video.status).toBe(206)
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
