import { describe, expect, it } from 'vitest'
import { playTurn, START, think, withoutTurn } from '../src/engine/state.ts'
import type { TurnResult } from '../src/engine/state.ts'
import { ACTIONS } from '../src/engine/types.ts'
import type { Action, World } from '../src/engine/types.ts'
import { roomFor, roomOf } from '../src/video/scenes.ts'

const play = (...actions: Action[]): TurnResult => {
  const [first, ...rest] = actions
  return rest.reduce((result, action) => playTurn(result.world, action), playTurn(START, first!))
}

const WITH_TOWEL: World = { ...START, location: 'bathroom' }

/** Every game a player can have, following the same rules as the server. */
function everyGame(check: (result: TurnResult) => void, world: World = START, seen = new Set<string>()): void {
  const key = JSON.stringify(world)
  if (seen.has(key)) return
  seen.add(key)
  for (const action of ACTIONS) for (const goesTo of ['none', 'bathroom', 'window'] as const) {
    if (withoutTurn(world, action, goesTo)) continue
    const result = playTurn(world, action, null, goesTo)
    check(result)
    if (!result.ending && result.world.turn < 5) everyGame(check, result.world, seen)
  }
}

describe('the clock, the fire and the smoke', () => {
  it('takes 15 seconds and 10 oxygen on the first turn', () => {
    expect(play('wait').world).toMatchObject({ turn: 1, time_left_sec: 75, oxygen: 90, fire_level: 1 })
  })
  it('grows the fire every second turn, and the smoke with it', () => {
    expect(play('wait', 'wait').world).toMatchObject({ oxygen: 80, fire_level: 2, smoke_level: 2 })
    expect(play('wait', 'wait', 'wait').world.oxygen).toBe(60)
  })
  it('halves smoke damage with a wet towel, or while crawling', () => {
    expect(playTurn(WITH_TOWEL, 'wet_towel').world.oxygen).toBe(95)
    expect(play('crawl_low').world.oxygen).toBe(95)
  })
  it('never changes the state it was given', () => {
    const before = structuredClone(START)
    ACTIONS.forEach((action) => playTurn(START, action))
    expect(START).toEqual(before)
  })
})

describe('outcomes', () => {
  it('keeps the front door shut forever and doubles the smoke damage', () => {
    const { world, outcome } = play('go_front_door', 'go_front_door')
    expect(outcome).toBe('blocked')
    expect(world).toMatchObject({ location: 'hallway', oxygen: 60, flags: { front_door_blocked: true } })
  })
  it('keeps the elevator out of reach, since it is past the burning front door', () => {
    expect(play('use_elevator')).toMatchObject({ outcome: 'blocked', ending: null, clip: 'blocked_door', world: { location: 'hallway' } })
  })
  it('opens the jammed window on the second pull, or at once with force', () => {
    expect(play('open_window')).toMatchObject({ outcome: 'blocked', clip: 'window_jammed' })
    expect(play('open_window', 'open_window').world.flags.window_open).toBe(true)
    expect(play('break_window').world.flags.window_open).toBe(true)
  })
  it('does not let the player out through a closed window', () => {
    expect(play('go_window')).toMatchObject({ outcome: 'blocked', world: { location: 'window' } })
  })
  it('saves time on the rescue call', () => expect(play('call_rescue').world.time_left_sec).toBe(80))
  it('hurts in the kitchen and sends the player back to the hallway', () => {
    expect(play('go_kitchen')).toMatchObject({ outcome: 'dangerous', world: { location: 'hallway', oxygen: 65 } })
  })
  it('does no smoke damage in the open air', () => {
    const { world } = play('break_window', 'go_window')
    expect(playTurn(world, 'call_rescue').world.oxygen).toBe(world.oxygen)
  })
  it('lets a complication cost oxygen', () => {
    expect(playTurn(START, 'wait', { text: 'The lights fail.', oxygen: 5 }).world.oxygen).toBe(85)
  })
})

describe('endings', () => {
  it('escaped_window: by ladder after calling, and only by ladder', () => {
    expect(play('call_rescue', 'break_window', 'go_window', 'wait')).toMatchObject({ ending: 'escaped_window', outcome: 'success' })
    expect(play('break_window', 'go_window', 'go_window')).toMatchObject({ ending: null, outcome: 'blocked', clip: 'too_high' })
    expect(play('break_window', 'go_window', 'shout_help', 'wait').ending).toBe('escaped_window')
  })
  it('rescued: called, then sheltered in the bathroom with a wet towel', () => {
    const { world } = playTurn(play('call_rescue').world, 'wet_towel', null, 'bathroom')
    const end = ['wait', 'wait', 'wait'].reduce((result) => playTurn(result.world, 'wait'), { world } as TurnResult)
    expect(end).toMatchObject({ ending: 'rescued', clip: 'rescued' })
    expect(end.world.oxygen).toBeGreaterThan(0)
  })
  it('rescued: at once when help is called, the smoke is kept out and the window is open or signaled', () => {
    expect(play('call_rescue', 'seal_door', 'break_window').ending).toBe('rescued')
    expect(play('signal_window', 'seal_door', 'call_rescue').ending).toBe('rescued')
    const towel = playTurn(play('call_rescue').world, 'wet_towel', null, 'bathroom').world
    expect(playTurn(towel, 'signal_window', null, 'window')).toMatchObject({ ending: 'rescued', world: { location: 'window' } })
    expect(play('seal_door', 'break_window').ending).toBeNull()
  })
  it('films a rescue on the balcony there', () => {
    expect(play('call_rescue', 'wait', 'wait', 'break_window', 'go_window')).toMatchObject({ ending: 'rescued', clip: 'escape_window' })
  })
  it('failed_smoke: out of oxygen, or out of turns without shelter', () => {
    expect(play('wait', 'wait', 'wait', 'wait', 'wait').ending).toBe('failed_smoke')
    expect(play('crawl_low', 'crawl_low', 'crawl_low', 'crawl_low', 'crawl_low').ending).toBe('failed_smoke')
  })
  it('failed_fire: the kitchen until the end', () => {
    expect(play('go_kitchen', 'go_kitchen', 'go_kitchen').ending).toBe('failed_fire')
  })
  it('always ends by the fifth turn, whatever the player does', () => {
    everyGame(({ ending, world }) => { if (world.turn === 5) expect(ending).not.toBeNull() })
  })
  it('kills only without oxygen, and never tells a success and a death together', () => {
    everyGame(({ ending, world, line, outcome }) => {
      if (ending) expect(ending.startsWith('failed')).toBe(world.oxygen <= 0)
      if (ending?.startsWith('failed')) {
        expect(outcome).not.toBe('success')
        expect(line).not.toMatch(/You have a way out|The air is cle|They found you|tears open|You soak|give your address/)
      }
      if (ending === 'rescued') expect(line).not.toMatch(/Nobody|does not help|do not get back up/)
    })
  })
})

describe('moves that are already done', () => {
  const done = (world: World, action: Action) => withoutTurn(world, action)
  it('answers "Already done" instead of taking a decision', () => {
    expect(done(play('call_rescue').world, 'call_rescue')).toMatch(/^Already done/)
    expect(done(playTurn(WITH_TOWEL, 'wet_towel').world, 'wet_towel')).toMatch(/^Already done/)
    expect(done(play('break_window').world, 'break_window')).toMatch(/^Already done/)
    expect(done(play('signal_window').world, 'signal_window')).toMatch(/^Already done/)
    expect(done(START, 'call_rescue')).toBeNull()
  })
})

describe('location', () => {
  const hallway = play('go_front_door').world
  it('never moves the player to a thing in another room', () => {
    for (const action of ['call_rescue', 'break_window', 'open_window', 'signal_window', 'wet_towel'] as const) expect(withoutTurn(hallway, action)).toMatch(/Go there first/)
    expect(withoutTurn(START, 'wet_towel')).toMatch(/bathroom/)
    expect(withoutTurn(START, 'wet_towel', 'bathroom')).toBeNull()
  })
  it('keeps the player at the window during a call', () => {
    expect(play('break_window', 'call_rescue').world.location).toBe('window')
  })
  it('reaches the balcony only through an open window', () => {
    expect(playTurn(START, 'shout_help', null, 'balcony').world.location).toBe('bedroom')
  })
  it('films the room the player is in', () => {
    everyGame(({ world, clip }) => { if (clip !== 'kitchen_danger') expect(roomFor(clip, world)).toBe(roomOf(world)) })
  })
})

describe('thinking', () => {
  it('costs 5 seconds and nothing else', () => {
    expect(think(START)).toEqual({ world: { ...START, time_left_sec: 85 }, ending: null })
  })
  it('ends the game at zero: found if help was called, lost in the smoke if not', () => {
    const called = play('call_rescue').world
    expect(think({ ...called, time_left_sec: 5 })).toMatchObject({ ending: 'rescued', world: { time_left_sec: 0 } })
    expect(think({ ...START, time_left_sec: 5 })).toMatchObject({ ending: 'failed_smoke', world: { oxygen: 0 } })
  })
  it('lets a turn that empties the clock end the game the same way', () => {
    expect(playTurn({ ...START, time_left_sec: 10 }, 'wait')).toMatchObject({ ending: 'failed_smoke', world: { time_left_sec: 0, oxygen: 0 } })
    const called = { ...play('call_rescue').world, time_left_sec: 10 }
    expect(playTurn(called, 'crawl_low')).toMatchObject({ ending: 'rescued', world: { time_left_sec: 0 } })
  })
})
