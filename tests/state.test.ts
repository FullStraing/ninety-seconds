import { describe, expect, it } from 'vitest'
import { playTurn, START } from '../src/engine/state.ts'
import type { TurnResult } from '../src/engine/state.ts'
import { ACTIONS } from '../src/engine/types.ts'
import type { Action, World } from '../src/engine/types.ts'

const play = (...actions: Action[]): TurnResult => {
  const [first, ...rest] = actions
  return rest.reduce((result, action) => playTurn(result.world, action), playTurn(START, first!))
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
    expect(play('wet_towel').world.oxygen).toBe(95)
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
    expect(play('call_rescue', 'wet_towel', 'wait', 'wait', 'wait')).toMatchObject({ ending: 'rescued', clip: 'rescued' })
  })
  it('films a rescue on the balcony there', () => {
    expect(play('call_rescue', 'wait', 'wait', 'break_window', 'go_window')).toMatchObject({ ending: 'rescued', clip: 'escape_window' })
  })
  it('failed_smoke: out of oxygen, or out of turns without shelter', () => {
    expect(play('wait', 'wait', 'wait', 'wait', 'wait').ending).toBe('failed_smoke')
    expect(play('wet_towel', 'wait', 'wait', 'wait', 'wait').ending).toBe('failed_smoke')
  })
  it('failed_fire: the kitchen until the end', () => {
    expect(play('go_kitchen', 'go_kitchen', 'go_kitchen').ending).toBe('failed_fire')
  })
  it('always ends by the fifth turn, whatever the player does', () => {
    const walk = (world: World, depth: number): void => ACTIONS.forEach((action) => {
      const { world: next, ending } = playTurn(world, action)
      if (depth === 5) expect(ending).not.toBeNull()
      else if (!ending) walk(next, depth + 1)
    })
    walk(START, 1)
  })
})
