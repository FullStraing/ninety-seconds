import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { kitchen } from '../src/level/stories/kitchen.ts'
import { yessf } from '../src/level/stories/yessf.ts'
import { introOf, StorySchema } from '../src/level/types.ts'
import { Briefing, FIRE_BRIEFING } from '../src/ui/Briefing.tsx'
import { FutureCards } from '../src/ui/FutureCards.tsx'
import { LevelEnd } from '../src/ui/LevelEnd.tsx'
import { marksOf } from '../src/ui/marks.ts'
import { Start } from '../src/ui/Start.tsx'

const html = renderToStaticMarkup

describe('the story before the game', () => {
  it.each([['fire', FIRE_BRIEFING.lines], ['kitchen', introOf(kitchen)], ['coworking', introOf(yessf)]])('%s opens with three short lines', (_, lines) => {
    expect(lines).toHaveLength(3)
    expect(lines.every((line) => line.split(' ').length <= 6)).toBe(true)
  })
  it('makes Claude write them for a new level, and falls back to the premise without them', () => {
    expect(StorySchema.safeParse({ ...kitchen, intro: undefined }).success).toBe(false)
    expect(introOf({ intro: [' ', ''], premise: 'The power fails. The door locks.' })).toEqual(['The power fails.', 'The door locks.'])
    expect(introOf({ intro: ['One.', 'Two.', 'Three.', 'Four.'], premise: '' })).toHaveLength(3)
  })
  it('starts in the dark with the first line and can be skipped', () => {
    const page = html(createElement(Briefing, { ...FIRE_BRIEFING, onDone: vi.fn() }))
    expect(page).toContain(FIRE_BRIEFING.lines[0])
    expect(page).not.toContain(FIRE_BRIEFING.lines[1])
    expect(page).toContain('SKIP')
  })
})

describe('the screens', () => {
  it('counts down from 90 on the first page', () => {
    const page = html(createElement(Start, { onStart: vi.fn(), onCreate: vi.fn(), onExample: vi.fn(), error: null }))
    expect(page).toContain('aria-label="90 seconds"')
    expect(page).not.toMatch(/in advance/i)
  })
  it('marks lived futures by how they went and the others as branches', () => {
    const watched = { at: 90, input: 'x' }
    const marks = marksOf([
      { ...watched, number: 1, choice: 'unlived', turn: null }, { ...watched, number: 2, choice: 'taken', turn: 1 },
      { ...watched, number: 3, choice: 'discarded', turn: null }, { ...watched, number: 4, choice: 'taken', turn: 2 },
    ], new Map([[1, true], [2, false]]))
    expect(marks.map(({ kind }) => kind)).toEqual(['lost', 'good', 'lost', 'bad'])
  })
  it('lets nobody choose before every film is there', () => {
    const card = { number: 1, strategy: 'fast', action: 'Run', outcome: null, seconds: 10, gauge: 15, clip: undefined } as const
    const cards = (clip: { url: string; poster: null } | undefined) => html(createElement(FutureCards, { cards: [{ ...card, clip }], photo: null, gaugeLabel: 'OXYGEN', busy: false, onPick: vi.fn() }))
    expect(cards(undefined)).toMatch(/disabled=""[^>]*>LIVE IT/)
    expect(cards({ url: '/x.mp4', poster: null })).not.toContain('disabled')
  })
  it('shows a way that works only after a loss', () => {
    const end = (isWon: boolean) => html(createElement(LevelEnd, { isWon, solution: ['pull the alarm'], onNew: vi.fn(), onHome: vi.fn() }))
    expect(end(false)).toContain('pull the alarm')
    expect(end(true)).not.toContain('pull the alarm')
  })
})
