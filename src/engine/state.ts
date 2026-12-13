import type { Action, ClipKey, Complication, Ending, Flags, Location, Outcome, Place, World } from './types.ts'

const TURN_SECONDS = 15
/** What changing your mind costs: the fire grows while you think. */
export const THINK_SECONDS = 5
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
    door_sealed: false,
    signaled: false,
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

function openWindow({ flags }: World): Effect {
  if (flags.window_tried) return { outcome: 'success', line: 'You throw your whole weight on the handle. The window tears open.', clip: 'break_window', location: 'window', flags: { window_open: true, window_jammed: false } }
  return { outcome: 'blocked', line: 'The window is jammed. It needs more force, or something heavy.', clip: 'window_jammed', location: 'window', flags: { window_tried: true } }
}

function shout({ location }: World): Effect {
  if (location === 'balcony') return { outcome: 'success', line: 'A neighbour hears you and calls the fire service.', clip: 'wait', flags: { called_rescue: true, signaled: true } }
  return { outcome: 'blocked', line: 'You shout, and you breathe in smoke. Nobody hears you from in here.', clip: 'wait' }
}

const signal = (world: World): Effect => (onBalcony(world)
  ? shout(world)
  : { outcome: 'success', line: 'You signal at the window. Someone on the street looks up and points at you.', clip: 'wait', location: 'window', flags: { signaled: true } })

const onBalcony = ({ location }: World): boolean => location === 'balcony'

const EFFECTS: Record<Action, (world: World) => Effect> = {
  go_front_door: () => ({ outcome: 'blocked', line: 'The kitchen is right next to the front door, and its flames reach across the only way to the stairs. You turn back, choking.', clip: 'blocked_door', location: 'hallway', smokeFactor: 2 }),
  use_elevator: () => ({ outcome: 'blocked', line: 'The elevator is outside, past the burning front door. Even if you reached it, it would be a trap. You turn back, choking.', clip: 'blocked_door', location: 'hallway', smokeFactor: 2 }),
  go_kitchen: () => ({ outcome: 'dangerous', line: 'You walk toward the source. The heat throws you back into the hallway.', clip: 'kitchen_danger', location: 'hallway', damage: KITCHEN_DAMAGE }),
  open_window: openWindow,
  break_window: () => ({ outcome: 'success', line: 'The glass gives way. You have a way out.', clip: 'break_window', location: 'window', flags: { window_open: true, window_jammed: false } }),
  signal_window: signal,
  seal_door: () => ({ outcome: 'success', line: 'You press clothes into the gap under the door. Less smoke gets in.', clip: 'crawl_low', flags: { door_sealed: true } }),
  go_bedroom: () => ({ outcome: 'success', line: 'You are back in the bedroom. The phone and the window are here.', clip: 'wait', location: 'bedroom' }),
  go_window: goWindow,
  go_bathroom: () => ({ outcome: 'success', line: 'You reach the bathroom. There is water here, and a towel on the rail.', clip: 'go_bathroom', location: 'bathroom' }),
  wet_towel: () => ({ outcome: 'success', line: 'You soak a towel in the bathroom. Pressed against the door gap, it holds back smoke.', clip: 'wet_towel', flags: { wet_towel: true } }),
  call_rescue: () => ({ outcome: 'success', line: 'You call the fire service and give your address and floor.', clip: 'call_rescue', flags: { called_rescue: true }, seconds: CALL_SECONDS }),
  crawl_low: () => ({ outcome: 'success', line: 'You drop to the floor. The air is clearer down here.', clip: 'crawl_low', smokeFactor: 0.5 }),
  shout_help: shout,
  wait: () => ({ outcome: 'dangerous', line: 'You wait. The fire does not.', clip: 'wait' }),
  other: () => ({ outcome: 'dangerous', line: 'That does not help. You lose seconds you needed.', clip: 'wait' }),
}

const LADDER_ACTIONS: readonly Action[] = ['go_window', 'wait', 'shout_help', 'signal_window', 'crawl_low', 'other']

const inBedroom = ({ location }: World): boolean => location === 'bedroom' || location === 'window'
const inBathroom = ({ location }: World): boolean => location === 'bathroom'

/** Where a move can be made. Things stay in their rooms, so a move never carries the player to them. */
const NEEDS: Partial<Record<Action, { readonly met: (world: World) => boolean; readonly hint: string }>> = {
  call_rescue: { met: inBedroom, hint: 'The phone is in the bedroom. Go there first, or do both at once: "go to the bedroom and call".' },
  wet_towel: { met: inBathroom, hint: 'The towel and the water are in the bathroom. Go there first, or do both at once: "go to the bathroom and wet a towel".' },
  open_window: { met: inBedroom, hint: 'The window is in the bedroom. Go there first, or do both at once: "go to the window and open it".' },
  break_window: { met: inBedroom, hint: 'The window is in the bedroom. Go there first, or do both at once: "go to the window and break it".' },
  signal_window: { met: (world) => inBedroom(world) || onBalcony(world), hint: 'The window is in the bedroom. Go there first, or do both at once: "go to the window and signal".' },
  seal_door: { met: (world) => inBedroom(world) || inBathroom(world), hint: 'There is no door to seal here. Go to the bedroom or the bathroom first.' },
}
const DONE: Partial<Record<Action, (world: World) => boolean>> = {
  call_rescue: ({ flags }) => flags.called_rescue,
  wet_towel: ({ flags }) => flags.wet_towel,
  open_window: ({ flags }) => flags.window_open,
  break_window: ({ flags }) => flags.window_open,
  signal_window: (world) => world.flags.signaled && !onBalcony(world),
  seal_door: ({ flags }) => flags.door_sealed,
  go_bedroom: inBedroom,
  go_bathroom: inBathroom,
}
const MOVES: readonly Action[] = ['go_front_door', 'use_elevator', 'go_kitchen', 'go_window', 'go_bathroom', 'go_bedroom']

/** Walks to the place the player named. The balcony can only be reached through an open window. */
function arrive(world: World, action: Action, goesTo: Place): World {
  if (goesTo === 'none' || MOVES.includes(action)) return world
  if (goesTo === 'balcony' && !world.flags.window_open) return world
  return { ...world, location: goesTo }
}

/** Why a move takes no decision: it is done already, or its place is elsewhere. Null means it can be played. */
export function withoutTurn(world: World, action: Action, goesTo: Place = 'none'): string | null {
  if (DONE[action]?.(world)) return 'Already done. Choose something else.'
  const need = NEEDS[action]
  return need && !need.met(arrive(world, action, goesTo)) ? need.hint : null
}

function effectOf(world: World, action: Action): Effect {
  if (onBalcony(world) && world.flags.called_rescue && LADDER_ACTIONS.includes(action)) return byLadder
  return EFFECTS[action](world)
}

function smokeDamage(world: World, factor: number): number {
  if (world.location === 'balcony' || world.location === 'outside') return 0 // open air
  return SMOKE_DAMAGE * world.smoke_level * factor * (world.flags.wet_towel || world.flags.door_sealed ? 0.5 : 1)
}

/** Help is on its way, the smoke is kept out, and the window is open or someone outside has seen the player. */
const isSafe = ({ flags }: World): boolean => flags.called_rescue && (flags.door_sealed || flags.wet_towel) && (flags.window_open || flags.signaled)

/** After the last decision the clock runs out, and the smoke with it. If nobody was called, it does not stop in time. */
function runOut(world: World): World {
  const damage = (smokeDamage(world, 1) * world.time_left_sec) / TURN_SECONDS
  const survives = world.flags.called_rescue || onBalcony(world)
  return { ...world, time_left_sec: 0, oxygen: survives ? Math.max(0, Math.round(world.oxygen - damage)) : 0 }
}

/** Death needs an empty oxygen gauge. Whoever still breathes at the end is found. */
function endingOf(world: World, action: Action): Ending | null {
  if (world.location === 'outside') return 'escaped_window'
  if (world.oxygen <= 0) return action === 'go_kitchen' ? 'failed_fire' : 'failed_smoke'
  return isSafe(world) || world.time_left_sec === 0 ? 'rescued' : null
}

const ENDING_LINES: Partial<Record<Ending, string>> = {
  failed_fire: 'The heat takes the last of your air.',
  rescued: 'A flashlight cuts through the smoke. They found you.',
  failed_smoke: 'The smoke fills your lungs. You do not get back up.',
}

/** A rescue is filmed where the player is. Rooms without a rescue clip show the last move. */
function endingClip(ending: Ending | null, { location }: World): ClipKey | null {
  if (ending === 'rescued') return location === 'balcony' ? 'escape_window' : location === 'bathroom' ? 'rescued' : null
  return ending === 'failed_smoke' ? 'failed_smoke' : null
}

/** One story per turn: a success is never told together with a death, nor a failure with a rescue. */
function tell({ line, outcome }: Effect, ending: Ending | null): Pick<TurnResult, 'line' | 'outcome'> {
  const last = ending && ENDING_LINES[ending]
  if (!last) return { line, outcome }
  const survived = !ending.startsWith('failed')
  if (survived === (outcome === 'success')) return { line: `${line} ${last}`, outcome }
  return { line: last, outcome: survived ? 'success' : 'dangerous' }
}

/** How a move is made: extra seconds, and how much of the smoke is breathed in. */
export interface Pace {
  readonly seconds: number
  readonly smoke: number
}
const STEADY: Pace = { seconds: 0, smoke: 1 }

/** The only place where the world changes. Takes a state and returns the next one. */
export function playTurn(world: World, action: Action, complication: Complication | null = null, goesTo: Place = 'none', pace: Pace = STEADY): TurnResult {
  const there = arrive(world, action, goesTo)
  const effect = effectOf(there, action)
  const turn = world.turn + 1
  const moved: World = { ...world, location: effect.location ?? there.location, flags: { ...world.flags, ...effect.flags } }
  const damage = smokeDamage(moved, (effect.smokeFactor ?? 1) * pace.smoke) + (effect.damage ?? 0) + (complication?.oxygen ?? 0)
  const fire = world.fire_level + (turn % 2 === 0 ? 1 : 0)
  const played: World = {
    ...moved,
    turn,
    time_left_sec: Math.max(0, world.time_left_sec - (effect.seconds ?? TURN_SECONDS) - pace.seconds),
    oxygen: Math.max(0, Math.round(world.oxygen - damage)),
    fire_level: fire,
    smoke_level: fire,
  }
  // Thinking can empty the clock before the last decision, so a clock at zero ends the game like the last turn does.
  const isOver = played.time_left_sec > 0 && endingOf(played, action) !== null
  const next = !isOver && (turn >= world.max_turns || played.time_left_sec === 0) ? runOut(played) : played
  const ending = endingOf(next, action)
  return { world: next, ...tell(effect, ending), clip: endingClip(ending, next) ?? effect.clip, ending }
}

/** The player watched a future and turned it down. It costs time, never a decision, oxygen or a step. */
export function think(world: World): { readonly world: World; readonly ending: Ending | null } {
  const left = Math.max(0, world.time_left_sec - THINK_SECONDS)
  if (left > 0) return { world: { ...world, time_left_sec: left }, ending: null }
  const out = runOut(world)
  return { world: out, ending: endingOf(out, 'wait') }
}
