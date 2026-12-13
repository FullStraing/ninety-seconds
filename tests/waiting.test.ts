import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { candidatesFrom } from '../src/engine/strategies.ts'
import { START } from '../src/engine/state.ts'
import { createGames } from '../src/server/game.ts'
import { SAFETY_TIPS } from '../src/ui/tips.ts'
import { Waiting } from '../src/ui/Waiting.tsx'
import { createFilm } from '../src/video/fastpan.ts'
import type { Film } from '../src/video/fastpan.ts'
import { buildPrompt } from '../src/video/promptBuilder.ts'
import { deedOf } from '../src/video/scenes.ts'

describe('while the player waits', () => {
  it('shows a spinner, what is going on and one safety tip', () => {
    const html = renderToStaticMarkup(createElement(Waiting, { title: 'FILMING' }))
    expect(html).toContain('class="spinner"')
    expect(html).toContain('FILMING')
    expect(SAFETY_TIPS.filter((tip) => html.includes(tip.replaceAll("'", '&#x27;')))).toHaveLength(1)
  })
  it('has enough short and different tips', () => {
    expect(new Set(SAFETY_TIPS).size).toBe(SAFETY_TIPS.length)
    expect(SAFETY_TIPS.length).toBeGreaterThanOrEqual(12)
    expect(SAFETY_TIPS.every((tip) => tip.length <= 130)).toBe(true)
  })
})

describe('films that show what the card says', () => {
  it('plays a film made in advance only in the moment it was made for', async () => {
    const film = vi.fn<Film>(async ({ room, path }) => ({ source: 'live', path, view: { room, frames: {} } }))
    const games = createGames({ ask: null, film, opening: async () => ({ room: 'bedroom', frames: {} }), fastModel: '', clipsDir: 'data/test' })
    const first = games.start()
    games.three(first.id)
    await vi.waitFor(() => expect(film).toHaveBeenCalledTimes(3))
    expect(film.mock.calls.map(([shot]) => shot.prepared)).toEqual(['three-fast', 'three-safe', 'three-creative'])

    film.mockClear()
    const second = games.start()
    await games.preview(second.id, 'call 911')
    games.commit(second.id)
    games.three(second.id)
    await vi.waitFor(() => expect(film).toHaveBeenCalledTimes(4))
    expect(film.mock.calls.map(([shot]) => shot.prepared)).toEqual(['fire-call', undefined, undefined, undefined])
  })
  it('needs no camera for them and goes on from their last frame', async () => {
    const simulate = vi.fn()
    const film = createFilm({ simulator: { name: 'test', simulate }, framesDir: 'public/frames', clipsDir: 'public/clips', seconds: 5, timeoutMs: 1000, cueMs: 0 })
    const path = join(await mkdtemp(join(tmpdir(), 'ninety-')), 'x.mp4')
    const shot = await film({ clip: 'break_window', room: 'bedroom', smokeLevel: 1, windowOpen: true, seed: 1, path, prepared: 'three-fast', view: { room: 'bedroom', frames: {} } })
    expect(simulate).not.toHaveBeenCalled()
    expect(shot.path).toBe('public/clips/three-fast.mp4')
    expect(shot.view.frames.bedroom?.length).toBeGreaterThan(1000)
  })
  it('walks across the room only when the thing is at its other end', async () => {
    const simulate = vi.fn(async () => new Uint8Array([1]))
    const film = createFilm({ simulator: { name: 'test', simulate }, framesDir: 'public/frames', clipsDir: 'public/clips', seconds: 5, timeoutMs: 5000 })
    const base = { room: 'bedroom', smokeLevel: 1, windowOpen: false, seed: 1, path: 'data/test/none.mp4' } as const
    const asked = async (spot: 'window' | 'door', at: 'window' | 'door') => {
      simulate.mockClear()
      await film({ ...base, clip: 'wait', spot, view: { room: 'bedroom', frames: {}, at } })
      return JSON.stringify(simulate.mock.calls[0])
    }
    expect(await asked('window', 'door')).toMatch(/to the big window/)
    expect(await asked('door', 'window')).toMatch(/to the closed grey door/)
    expect(await asked('window', 'window')).not.toMatch(/across the whole room/)
  })
  it('ends a signal with a signal, not with a cough', () => {
    const base = { room: 'bedroom', smokeLevel: 1, seconds: 5 } as const
    const seal = buildPrompt({ ...base, clip: 'crawl_low', outcome: deedOf('seal_door', 'bedroom') })
    expect(seal).toMatch(/pushes grey cloth into the gap/)
    const signal = buildPrompt({ ...base, clip: 'wait', attempt: 'lifts a phone', outcome: deedOf('signal_window', 'bedroom') })
    expect(signal).toMatch(/keeps waving the bright light/)
    expect(signal).not.toMatch(/coughs/)
  })
  it('never offers a lamp that nobody picks up', () => {
    expect(candidatesFrom(START).map(({ headline }) => headline).join(' ')).not.toMatch(/lamp/i)
  })
})
