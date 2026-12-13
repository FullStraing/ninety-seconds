import type { Action, ClipKey, Location, World } from '../engine/types.ts'

export const SCENES = ['bedroom', 'window', 'window_open', 'hallway', 'bathroom', 'kitchen', 'elevator', 'balcony', 'ladder'] as const
export type Scene = (typeof SCENES)[number]

/** What the first frame shows. Each scene also has a still in public/frames. */
export const SCENE_TEXT: Record<Scene, string> = {
  bedroom: 'A small apartment bedroom at night with an unmade bed, a wooden chair, and a nightstand with a phone on it. Grey smoke hangs under the ceiling. The person stands beside the bed, seen from behind at an angle.',
  window: 'A bedroom corner at night with one closed window on the wall and a wooden chair beside it. Grey smoke hangs under the ceiling. The person stands right at the window, seen from behind, both hands near the handle.',
  window_open: 'A bedroom corner at night with one broken window, its frame open to a dark balcony outside. Grey smoke hangs under the ceiling. The person stands right at the open window, seen from behind.',
  hallway: 'A narrow apartment hallway at night. Tall flames burn all the way up both sides of the closed front door at the far end, and thick black smoke rolls along the ceiling. The person stands close to the camera, seen from behind, five metres away from the door.',
  bathroom: 'A small bathroom with white tiles on every wall, a bathtub, a sink, a mirror, a white towel on a rail and a closed wooden door, at night. Thin grey smoke comes in under the door. The person stands at the sink, seen from the side.',
  kitchen: 'An apartment hallway at night that opens into a kitchen. Large orange flames climb the kitchen cabinets and black smoke rolls along the ceiling. The person stands in the hallway, seen from behind, several steps from the flames.',
  elevator: 'The inside of a small steel elevator at night, seen from its back wall. The doors are open and grey smoke drifts in the corridor outside. The person stands in the elevator facing the doors, seen from behind.',
  balcony: 'A small apartment balcony at night, high above a city street with blue emergency lights far below. A broken window with smoke coming out is behind the person. The person stands at the railing, seen from the side.',
  ladder: 'A small apartment balcony at night, high above a city street with flashing blue emergency lights far below. A long silver fire engine rescue ladder rises from the street and its top rests against the balcony railing. The person stands at the railing next to the top of the ladder, seen from the side.',
}

interface Beat {
  /** Where the clip plays. null keeps the scene of the player's location. */
  readonly scene: Scene | null
  readonly attempt: string
  readonly outcome: string
}

export const BEATS: Record<ClipKey, Beat> = {
  intro: { scene: 'bedroom', attempt: 'looks up at the smoke under the ceiling', outcome: 'coughs, covers the mouth with one arm and turns toward the orange glow' },
  blocked_door: { scene: 'hallway', attempt: 'walks quickly toward the front door', outcome: 'recoils from the flames and smoke, turns back coughing, and the front door stays shut' },
  window_jammed: { scene: 'window', attempt: 'grabs the window handle with both hands and pulls hard', outcome: 'keeps pulling, but the window does not move at all and stays shut, while the smoke thickens' },
  break_window: { scene: 'window', attempt: 'lifts the wooden chair and swings it at the window', outcome: 'smashes the glass, which shatters outward and leaves an open frame with night air rushing in' },
  wet_towel: { scene: 'bathroom', attempt: 'holds a white towel under the running tap', outcome: 'kneels and presses the soaked towel along the gap under the closed door' },
  call_rescue: { scene: 'bedroom', attempt: 'grabs the phone from the nightstand', outcome: 'holds the phone to the ear and speaks urgently, crouching below the smoke' },
  elevator_fatal: { scene: 'elevator', attempt: 'presses the elevator button again and again', outcome: 'bends over coughing as thick grey smoke pours in from the ceiling and the lights flicker and go dark' },
  kitchen_danger: { scene: 'kitchen', attempt: 'takes two steps toward the burning kitchen with one arm raised', outcome: 'turns around toward the camera and hurries back, covering the face with one arm, while the flames behind grow much taller' },
  escape_window: { scene: 'ladder', attempt: 'reaches out and takes hold of the rescue ladder with both hands', outcome: 'swings one leg over the railing and steps onto the rungs of the ladder' },
  rescued: { scene: 'bathroom', attempt: 'crouches low beside the closed door', outcome: 'raises one arm as the wooden door swings open and bright white light floods in through the smoke' },
  failed_smoke: { scene: null, attempt: 'bends over coughing', outcome: 'sinks to the floor and lies still as thick grey smoke fills the whole room' },
  wait: { scene: null, attempt: 'stands still and looks around', outcome: 'coughs and crouches as the smoke sinks lower and the orange glow grows brighter' },
  go_bathroom: { scene: 'bathroom', attempt: 'leans on the sink and looks around', outcome: 'turns on the tap and reaches for the white towel' },
  to_balcony: { scene: 'window_open', attempt: 'puts one leg over the window sill', outcome: 'climbs out through the broken window onto the dark balcony' },
  crawl_low: { scene: null, attempt: 'drops to hands and knees', outcome: 'crawls forward along the floor, keeping the head below the smoke' },
}

function sceneAt(location: Location, world: World): Scene {
  if (location === 'window') return world.flags.window_open ? 'window_open' : 'window'
  if (location === 'kitchen_door') return 'kitchen'
  return location === 'outside' ? 'balcony' : location
}

/** The scene to film for a turn. World is the state after the turn. */
export const sceneFor = (clip: ClipKey, world: World): Scene => BEATS[clip].scene ?? sceneAt(world.location, world)

/** Actions that share a clip with another one need words of their own. */
export const ATTEMPTS: Partial<Record<Action, string>> = {
  shout_help: 'cups both hands around the mouth and shouts for help',
  open_window: 'grabs the window handle with both hands and pulls hard',
}
