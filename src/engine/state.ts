import type { Action, ClipKey, Complication, Ending, Flags, Location, Outcome, World } from './types.ts'

const TURN_SECONDS = 15
const CALL_SECONDS = 10
const SMOKE_DAMAGE = 10
const KITCHEN_DAMAGE = 25

export const START: World = {
  turn: 0,
  max_turns: 5,
  time_left_sec: 90,
  oxygen: 100,
  location: 'bedroom',
  fire_level: 1,
  smoke_level: 1,
  flags: {
    front_door_blocked: true,
    elevator_dead: true,
    window_jammed: true,
    window_tried: false,
    window_open: false,
    called_rescue: false,
    wet_towel: false,
  },
}

/** What an action does before the fire and the smoke take their turn. */
interface Effect {
  readonly outcome: Outcome
  readonly line: string
  readonly clip: ClipKey
  readonly location?: Location
  readonly flags?: Partial<Flags>
  readonly smokeFactor?: number
  readonly damage?: number
  readonly seconds?: number
}

export interface TurnResult {
  readonly world: World
  readonly outcome: Outcome
  readonly line: string
  readonly clip: ClipKey
  readonly ending: Ending | null
}

const byLadder: Effect = { outcome: 'success', line: 'The rescue ladder reaches the balcony. You climb down to the street.', clip: 'escape_window', location: 'outside' }

function goWindow({ location, flags }: World): Effect {
  if (location === 'balcony') {
    if (flags.called_rescue) return byLadder
    return { outcome: 'blocked', line: 'You look over the railing. Five floors, and nothing to climb down on. Nobody knows you are here yet.', clip: 'too_high' }
  }
  if (flags.window_open) return { outcome: 'success', line: 'You climb out onto the balcony. The air is clean here.', clip: 'to_balcony', location: 'balcony' }
  return { outcome: 'blocked', line: 'You reach the window. It is shut, and the frame looks warped.', clip: 'window_jammed', location: 'window' }
}

function openWindow({ location, flags }: World): Effect {
  if (flags.window_open) return { outcome: 'success', line: 'The window is already open. The balcony is right behind it.', clip: 'wait', location: location === 'balcony' ? 'balcony' : 'window' }
  if (flags.window_tried) return { outcome: 'success', line: 'You throw your whole weight on the handle. The window tears open.', clip: 'break_window', location: 'window', flags: { window_open: true, window_jammed: false } }
  return { outcome: 'blocked', line: 'The window is jammed. It needs more force, or something heavy.', clip: 'window_jammed', location: 'window', flags: { window_tried: true } }
}

function shout({ location }: World): Effect {
  if (location === 'balcony') return { outcome: 'success', line: 'A neighbour hears you and calls the fire service.', clip: 'wait', flags: { called_rescue: true } }
  return { outcome: 'blocked', line: 'You shout, and you breathe in smoke. Nobody hears you from in here.', clip: 'wait' }
}

const onBalcony = ({ location }: World): boolean => location === 'balcony'

const EFFECTS: Record<Action, (world: World) => Effect> = {
  go_front_door: () => ({ outcome: 'blocked', line: 'The kitchen is right next to the front door, and its flames reach across the only way to the stairs. You turn back, choking.', clip: 'blocked_door', location: 'hallway', smokeFactor: 2 }),
  use_elevator: () => ({ outcome: 'blocked', line: 'The elevator is outside, past the burning front door. Even if you reached it, it would be a trap. You turn back, choking.', clip: 'blocked_door', location: 'hallway', smokeFactor: 2 }),
  go_kitchen: () => ({ outcome: 'dangerous', line: 'You walk toward the source. The heat throws you back into the hallway.', clip: 'kitchen_danger', location: 'hallway', damage: KITCHEN_DAMAGE }),
  open_window: openWindow,
  break_window: (world) => (world.flags.window_open
    ? openWindow(world)
    : { outcome: 'success', line: 'The glass gives way. You have a way out.', clip: 'break_window', location: 'window', flags: { window_open: true, window_jammed: false } }),
  go_window: goWindow,
  go_bathroom: () => ({ outcome: 'success', line: 'You reach the bathroom. There is water here, and a towel on the rail.', clip: 'go_bathroom', location: 'bathroom' }),
  wet_towel: () => ({ outcome: 'success', line: 'You soak a towel in the bathroom. Pressed against the door gap, it holds back smoke.', clip: 'wet_towel', location: 'bathroom', flags: { wet_towel: true } }),
  call_rescue: (world) => ({ outcome: 'success', line: 'You call the fire service and give your address and floor.', clip: 'call_rescue', location: onBalcony(world) ? 'balcony' : 'bedroom', flags: { called_rescue: true }, seconds: CALL_SECONDS }),
  crawl_low: () => ({ outcome: 'success', line: 'You drop to the floor. The air is clearer down here.', clip: 'crawl_low', smokeFactor: 0.5 }),
  shout_help: shout,
  wait: () => ({ outcome: 'dangerous', line: 'You wait. The fire does not.', clip: 'wait' }),
  other: () => ({ outcome: 'dangerous', line: 'That does not help. You lose seconds you needed.', clip: 'wait' }),
}

const LADDER_ACTIONS: readonly Action[] = ['go_window', 'wait', 'shout_help', 'crawl_low', 'open_window', 'break_window', 'other']

function effectOf(world: World, action: Action): Effect {
  if (onBalcony(world) && world.flags.called_rescue && LADDER_ACTIONS.includes(action)) return byLadder
  return EFFECTS[action](world)
}

function smokeDamage(world: World, factor: number): number {
  if (world.location === 'balcony' || world.location === 'outside') return 0 // open air
  return SMOKE_DAMAGE * world.smoke_level * factor * (world.flags.wet_towel ? 0.5 : 1)
}

/** Shelter: open air, or the bathroom with a wet towel against the smoke. */
const isSheltered = ({ location, flags }: World): boolean => location === 'balcony' || (location === 'bathroom' && flags.wet_towel)

function endingOf(world: World, action: Action): Ending | null {
  if (world.location === 'outside') return 'escaped_window'
  if (world.oxygen <= 0) return action === 'go_kitchen' ? 'failed_fire' : 'failed_smoke'
  if (world.turn < world.max_turns) return null
  return world.flags.called_rescue && isSheltered(world) ? 'rescued' : 'failed_smoke'
}

const ENDING_LINES: Partial<Record<Ending, string>> = {
  failed_fire: 'The heat takes the last of your air.',
  rescued: 'A flashlight cuts through the smoke. They found you.',
  failed_smoke: 'The smoke fills your lungs. You do not get back up.',
}

/** Rescue on the balcony is filmed there, not in the bathroom. */
function endingClip(ending: Ending | null, { location }: World): ClipKey | null {
  if (ending === 'rescued') return location === 'balcony' ? 'escape_window' : 'rescued'
  return ending === 'failed_smoke' ? 'failed_smoke' : null
}

/** The only place where the world changes. Takes a state and returns the next one. */
export function playTurn(world: World, action: Action, complication: Complication | null = null): TurnResult {
  const effect = effectOf(world, action)
  const turn = world.turn + 1
  const moved: World = { ...world, location: effect.location ?? world.location, flags: { ...world.flags, ...effect.flags } }
  const damage = smokeDamage(moved, effect.smokeFactor ?? 1) + (effect.damage ?? 0) + (complication?.oxygen ?? 0)
  const fire = world.fire_level + (turn % 2 === 0 ? 1 : 0)
  const next: World = {
    ...moved,
    turn,
    time_left_sec: Math.max(0, world.time_left_sec - (effect.seconds ?? TURN_SECONDS)),
    oxygen: Math.max(0, Math.round(world.oxygen - damage)),
    fire_level: fire,
    smoke_level: fire,
  }
  const ending = endingOf(next, action)
  const line = [effect.line, ending ? ENDING_LINES[ending] : undefined].filter(Boolean).join(' ')
  const clip = endingClip(ending, next) ?? effect.clip
  return { world: next, outcome: effect.outcome, line, clip, ending }
}
