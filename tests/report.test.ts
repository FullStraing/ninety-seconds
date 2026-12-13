import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { hintsFrom } from '../src/engine/strategies.ts'
import { playTurn, START } from '../src/engine/state.ts'
import { ACTIONS } from '../src/engine/types.ts'
import type { Action, Location } from '../src/engine/types.ts'
import { yessf } from '../src/level/stories/yessf.ts'
import { createLevels } from '../src/level/service.ts'
import { ADVICE, topicOf } from '../src/report/advice.ts'
import { bestWay, fireReport } from '../src/report/fire.ts'
import { levelReport } from '../src/report/level.ts'
import { curveOf, lessonsOf } from '../src/report/model.ts'
import { walk } from '../src/report/plan.ts'
import { createGames } from '../src/server/game.ts'
import { createStoredGames } from '../src/server/stored.ts'
import { preparedFor } from '../src/video/scenes.ts'
import { FirePlan } from '../src/ui/report/FirePlan.tsx'
import { hintsOf } from '../src/ui/hints.ts'
import { ReportPage } from '../src/ui/report/ReportPage.tsx'

const picture = () => '/x.jpg'
const gamesWith = (random: () => number) => createGames({ ask: null, film: async () => { throw new Error('nothing is filmed') }, opening: async () => ({ room: 'bedroom', frames: {} }), fastModel: '', clipsDir: '', random })
const levelsWith = (random: () => number) => createLevels({ ask: async () => { throw new Error('nobody is asked') }, camera: { simulate: async () => { throw new Error('nothing is filmed') } } as never, authorModel: '', fastModel: '', clipsDir: '', seconds: 5, timeoutMs: 1000, cueMs: 0, random })
const sequence = (seed: number) => { let state = seed; return () => { state = (state * 16_807) % 2_147_483_647; return state / 2_147_483_647 } }

describe('SKIP TO REPORT', () => {
  it('finishes the fire at once, and every ending gives a full report', () => {
    const reports = Array.from({ length: 60 }, (_, index) => {
      const games = gamesWith(sequence(index + 11))
      const game = games.finish(games.start().id)
      expect(game.ending).not.toBeNull()
      expect(game.history.every(({ isAuto }) => isAuto)).toBe(true)
      return fireReport(game, picture)
    })
    expect(new Set(reports.map(({ score }) => score)).size).toBeGreaterThan(5)
    expect(new Set(reports.map(({ isWon }) => isWon)).size).toBe(2)
    for (const report of reports) {
      const times = curveOf(report).map(({ time }) => time)
      expect(times).toEqual(times.toSorted((a, b) => b - a))
      expect(report.parts.reduce((sum, { points }) => sum + points, 0)).toBe(report.score)
      expect(lessonsOf(report.steps)).toHaveLength(4)
    }
  })
  it('keeps what the player did before, and drops a future still on screen', async () => {
    const games = createStoredGames()
    const { id } = games.start()
    await games.preview(id, 'smash the window')
    games.commit(id)
    await games.preview(id, 'call 911')
    const game = games.finish(id)
    expect(game.history[0]).toMatchObject({ action: 'break_window' })
    expect(game.history[0]?.isAuto).toBeUndefined()
    expect(game.history[1]?.isAuto).toBe(true)
    expect(() => games.finish(id)).toThrow('This game is over.')
  })
  it('finishes a photo level, with a picture for each move', async () => {
    const photo = new Uint8Array([1])
    const results = await Promise.all(Array.from({ length: 30 }, async (_, index) => {
      const levels = levelsWith(sequence(index + 5))
      const { id } = levels.start(yessf, [photo, photo, photo, photo])
      const { game } = levels.finish(id)
      if (index === 0) expect((await levels.still(id, 1)).length).toBeGreaterThan(0)
      return levelReport(game!, picture)
    }))
    expect(new Set(results.map(({ score }) => score)).size).toBeGreaterThan(3)
    expect(results.every(({ score, steps, best }) => score >= 0 && score <= 100 && steps.length > 0 && best.length > 0)).toBe(true)
  })
})

describe('moves to press', () => {
  it('never offers a move that is refused, and starts with the filmed ones', () => {
    const { world } = playTurn(START, 'break_window')
    const hints = hintsFrom(world, [], (action) => preparedFor(playTurn(world, action).clip, action, ['break_window']) !== undefined)
    expect(hints.slice(0, 2)).toEqual(['Call 911', 'Run out through the front door'])
    expect(hintsFrom(world, ['Call 911'], () => false)).not.toContain('Call 911')
  })
  it('plays the demo way out with stored films only', async () => {
    const games = createStoredGames()
    const { id } = games.start()
    const first = games.three(id)
    const next = games.commit(id, first.previews.find(({ strategy }) => strategy === 'fast')?.number)
    const films: string[] = []
    const press = async (wanted: string) => {
      const now = films.length === 0 ? next : last
      expect(hintsOf(now)).toContain(wanted)
      const { previews } = await games.preview(id, wanted)
      films.push((await games.futureClip(id, previews[0]!.number)).path)
      last = games.commit(id)
    }
    let last = next
    for (const wanted of ['Call 911', 'Climb out to the balcony', 'Wait for the ladder']) await press(wanted)
    expect(films).toEqual(['/clips/fire-call-fast.mp4', '/clips/fire-climb.mp4', '/clips/escape_window.mp4'])
    expect(last.ending).toBe('escaped_window')
  })
  it('refuses a move that means nothing here, for free', async () => {
    const games = createStoredGames()
    const { id } = games.start()
    await expect(games.preview(id, 'dance a tango')).rejects.toThrow('That would not help here')
  })
})

describe('the report', () => {
  it('knows the shortest way out, and it works', () => {
    const path = bestWay()
    const end = path.reduce((state, action) => playTurn(state.world, action), { world: START } as ReturnType<typeof playTurn>)
    expect(path.length).toBeLessThanOrEqual(3)
    expect(end.ending).toBe('rescued')
  })
  it('walks through doors only', () => {
    expect(walk('bedroom', 'hallway')).toHaveLength(4)
    expect(walk('bedroom', 'window')).toHaveLength(2)
    expect(walk('hallway', 'hallway')).toHaveLength(1)
  })
  it.each([['Take the elevator', 'lift'], ['Pour water over the machine', 'no_water'], ['Grab your laptop first', 'stay_out'], ['Run straight to the cafe', 'low'], ['Look for a floor plan on the wall', 'two_ways'], ['Leave by the back door', null]])('links "%s" to %s', (input, topic) => expect(topicOf(input)).toBe(topic))
  it('names a source for every piece of advice', () => {
    for (const { source, url } of Object.values(ADVICE)) {
      expect(source).not.toBe('')
      expect(url).toMatch(/^https:/)
    }
  })
  it('draws any game: every action, every place', () => {
    const places: readonly Location[] = ['hallway', 'bathroom', 'kitchen_door', 'window', 'balcony', 'outside', 'bedroom']
    const steps = places.map((place, index) => ({ turn: index + 1, input: 'Move', line: 'It failed.', verdict: 'bad' as const, place, before: { time: 90, gauge: 100 }, after: { time: 80, gauge: 90 }, isAuto: false, topic: null, picture: '/x.jpg' }))
    expect(renderToStaticMarkup(createElement(FirePlan, { steps }))).not.toContain('NaN')
    const history = ACTIONS.slice(0, 5).reduce<ReturnType<typeof playTurn>[]>((past, action: Action) => [...past, playTurn(past.at(-1)?.world ?? START, action)], [])
      .map(({ world, outcome, line, clip }, index) => ({ turn: world.turn, input: 'x', action: ACTIONS[index]!, outcome, line, clip, complication: null, after: world }))
    const report = fireReport({ history, futures: [], ending: 'failed_smoke' }, picture)
    const page = renderToStaticMarkup(createElement(ReportPage, { report, plan: null, onAgain: () => undefined, onHome: () => undefined }))
    expect(page).toContain('LOST IN THE SMOKE')
    expect(page).not.toContain('NaN')
  })
})
