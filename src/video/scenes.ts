import type { Action, ClipKey, World } from '../engine/types.ts'

/** The apartment. Every room has one camera that never moves, and the fire has one place: the kitchen. */
export const ROOMS = ['bedroom', 'hallway', 'bathroom', 'kitchen', 'balcony'] as const
export type Room = (typeof ROOMS)[number]
/** Stills that open a room the player has not seen yet. bedroom_open is the bedroom after the window breaks. */
export const STILLS = ['bedroom', 'bedroom_open', 'hallway', 'bathroom', 'kitchen', 'balcony'] as const
export type Still = (typeof STILLS)[number]

interface RoomText {
  readonly look: string
  /** Where the fire is, as seen from this room. Goes into every prompt for the room. */
  readonly fire: string
  /** Where the person stands in the still. */
  readonly pose: string
}

/** Never names the kitchen: FastPAN2 draws what it reads, and put a stove next to the bed. */
const ELSEWHERE = 'There is no fire in this room. It burns far away, behind closed doors. The only light is a dim bedside lamp and the moon.'

export const ROOM_TEXT: Record<Room, RoomText> = {
  bedroom: {
    look: 'A very small apartment bedroom at night. On the left there is a closed white door and a narrow bed. On the right there is one window with a white frame and a handle. A wooden chair and a small table with a phone stand directly in front of the window.',
    fire: `${ELSEWHERE} Grey smoke seeps in around the closed door and hangs under the ceiling inside the room. Outside the window the night is clear and dark.`,
    pose: 'The person stands right at the window, close to the camera, and can touch the handle, the chair and the phone. Seen from the side from head to feet.',
  },
  hallway: {
    look: 'A long narrow apartment hallway at night with plain walls, seen from its near end. At the far end is the front door, and right beside it on the left is the open doorway of a burning kitchen.',
    fire: 'A wall of large flames pours out of the kitchen doorway at the far end and fills the whole width of the hallway from floor to ceiling in front of the front door, so nobody can reach it. Black smoke rolls along the ceiling. The near half of the hallway does not burn.',
    pose: 'The person stands in the near half of the hallway, close to the camera, seen from behind, many steps away from the flames.',
  },
  bathroom: {
    look: 'A small bathroom with white tiles on every wall, a bathtub, a sink, a mirror, a white towel on a rail and a closed wooden door, at night.',
    fire: 'There is no fire in this room. It burns far away, behind closed doors. Thin grey smoke comes in under the closed door.',
    pose: 'The person stands at the sink, seen from the side.',
  },
  kitchen: {
    look: 'An apartment hallway at night that opens into a kitchen with white cabinets. The stove is on the right.',
    fire: 'The only fire burns on the stove and the cabinet above it, on the right. Black smoke rolls along the ceiling.',
    pose: 'The person stands in the hallway, seen from behind, several steps from the flames.',
  },
  balcony: {
    look: 'A small private balcony on the fifth floor at night, only two metres long, seen from close up. One open bedroom window with a white frame is in the wall on the left. A metal railing is on the right, and beyond it are city lights far below.',
    fire: 'There are no flames on the balcony. A little grey smoke drifts out of the dark bedroom window.',
    pose: 'The person stands in the centre of the frame, close to the camera, at the railing, seen from the side from head to feet.',
  },
}

interface Beat {
  /** null films the room the player is in. */
  readonly room: Room | null
  readonly attempt: string
  readonly outcome: string
}

export const BEATS: Record<ClipKey, Beat> = {
  intro: { room: 'bedroom', attempt: 'looks up at the smoke under the ceiling', outcome: 'coughs, covers the mouth with one arm and looks toward the door' },
  blocked_door: { room: 'hallway', attempt: 'takes two careful steps toward the flames', outcome: 'stops far from the flames, shields the face with one arm and backs away from the heat toward the camera' },
  window_jammed: { room: 'bedroom', attempt: 'grabs the window handle with both hands and pulls hard', outcome: 'keeps pulling, but the window does not move and stays shut' },
  break_window: { room: 'bedroom', attempt: 'lifts the wooden chair with both hands and swings it at the window', outcome: 'hits the window hard, the glass shatters into many falling pieces and the window swings wide open into the night' },
  wet_towel: { room: 'bathroom', attempt: 'takes the white towel and holds it under the running tap', outcome: 'kneels at the closed door and presses the wet towel along the gap under it' },
  call_rescue: { room: 'bedroom', attempt: 'picks up the phone from the small table', outcome: 'holds the phone to the ear and speaks, crouching below the smoke' },
  kitchen_danger: { room: 'kitchen', attempt: 'takes two steps toward the burning kitchen with one arm raised', outcome: 'turns around toward the camera and hurries back, covering the face with one arm' },
  escape_window: { room: 'balcony', attempt: 'waves one arm at the street below', outcome: 'holds the railing while a long silver fire engine ladder rises up from below and stops against the railing' },
  rescued: { room: 'bathroom', attempt: 'crouches low beside the closed door', outcome: 'raises one arm as the wooden door swings open and bright white light floods in through the smoke' },
  failed_smoke: { room: null, attempt: 'bends over coughing', outcome: 'sinks slowly to the floor and lies still as the smoke gets thicker' },
  wait: { room: null, attempt: 'stands still and looks around', outcome: 'coughs and crouches as the smoke sinks lower' },
  go_bathroom: { room: 'bathroom', attempt: 'leans on the sink and looks around', outcome: 'turns on the tap and looks at the white towel' },
  to_balcony: { room: 'balcony', attempt: 'steps away from the window to the railing', outcome: 'holds the railing with both hands, breathes deeply and looks down at the street' },
  too_high: { room: 'balcony', attempt: 'leans over the railing and looks straight down', outcome: 'grips the railing tightly, shakes the head and steps back from the edge' },
  crawl_low: { room: null, attempt: 'drops to hands and knees', outcome: 'stays low and crawls slowly along the floor below the smoke' },
}

export function roomOf({ location }: World): Room {
  if (location === 'window') return 'bedroom'
  if (location === 'kitchen_door') return 'kitchen'
  return location === 'outside' ? 'balcony' : location
}

/** The room to film for a turn. World is the state after the turn. */
export const roomFor = (clip: ClipKey, world: World): Room => BEATS[clip].room ?? roomOf(world)

export const stillFor = (room: Room, windowOpen: boolean): Still => (room === 'bedroom' && windowOpen ? 'bedroom_open' : room)

/** Stored clips of moves that can happen in any room, so the stored version never jumps back to the bedroom. */
export const VARIANTS = [
  'wait-hallway', 'wait-bathroom', 'wait-kitchen', 'wait-balcony', 'wait-bedroom_open',
  'crawl_low-hallway', 'crawl_low-bathroom', 'crawl_low-kitchen', 'crawl_low-balcony', 'crawl_low-bedroom_open',
  'failed_smoke-hallway', 'failed_smoke-bathroom', 'failed_smoke-kitchen', 'failed_smoke-bedroom_open',
  'call_rescue-bedroom_open',
] as const
export type StoredClip = ClipKey | (typeof VARIANTS)[number]

export function storedClip(clip: ClipKey, room: Room, windowOpen: boolean): StoredClip {
  const name = `${clip}-${stillFor(room, windowOpen)}`
  return VARIANTS.find((variant) => variant === name) ?? clip
}

/** How the person leaves one room, so the next one never starts out of nowhere. */
export function exitFrom(from: Room, to: Room): string {
  if (from === 'bedroom' && to === 'balcony') return 'walks to the open window and climbs out through it'
  if (from === 'balcony') return 'turns around and climbs back in through the open window'
  if (from === 'hallway' || from === 'kitchen') return 'turns the back to the fire, so the face is visible, and hurries away from the flames straight toward the camera, growing larger in the frame until the body passes the camera'
  return 'turns around, walks toward the camera and passes it, leaving the space behind empty'
}

/** Actions that share a clip with another one need words of their own. */
export const ATTEMPTS: Partial<Record<Action, string>> = {
  shout_help: 'cups both hands around the mouth and shouts for help',
  signal_window: 'stands at the window and waves a bright cloth',
  seal_door: 'kneels at the door and presses clothes into the gap under it',
  go_bedroom: 'walks into the room and looks around',
  open_window: 'grabs the window handle with both hands and pulls hard',
}
