import type { Location } from '../engine/types.ts'

export interface Point {
  readonly x: number
  readonly y: number
}
/** The apartment from above, in the units of the drawing. */
export const SPOTS: Record<Location, Point> = {
  bedroom: { x: 440, y: 120 }, window: { x: 560, y: 120 }, balcony: { x: 632, y: 120 }, outside: { x: 722, y: 250 },
  hallway: { x: 300, y: 292 }, bathroom: { x: 255, y: 110 }, kitchen_door: { x: 205, y: 292 },
}
const BEDROOM_DOOR: Point = { x: 385, y: 230 }
const HALL_AT_BEDROOM: Point = { x: 385, y: 292 }
const BATH_DOOR: Point = { x: 255, y: 230 }
const HALL_AT_BATH: Point = { x: 255, y: 292 }

/** The way from each place to the hallway. The walk between two places is one way out and the other back. */
const TO_HALL: Record<Location, readonly Point[]> = {
  bedroom: [SPOTS.bedroom, BEDROOM_DOOR, HALL_AT_BEDROOM],
  window: [SPOTS.window, SPOTS.bedroom, BEDROOM_DOOR, HALL_AT_BEDROOM],
  balcony: [SPOTS.balcony, SPOTS.window, SPOTS.bedroom, BEDROOM_DOOR, HALL_AT_BEDROOM],
  outside: [SPOTS.outside, SPOTS.balcony, SPOTS.window, SPOTS.bedroom, BEDROOM_DOOR, HALL_AT_BEDROOM],
  bathroom: [SPOTS.bathroom, BATH_DOOR, HALL_AT_BATH],
  hallway: [SPOTS.hallway],
  kitchen_door: [SPOTS.kitchen_door],
}

/** The walk between two places, through the doors and never through a wall. */
export function walk(from: Location, to: Location): readonly Point[] {
  const out = TO_HALL[from]
  const back = TO_HALL[to]
  const meet = out.findIndex((point) => back.includes(point))
  if (meet < 0) return [...out, ...back.toReversed()]
  const shared = out[meet] as Point
  return [...out.slice(0, meet + 1), ...back.slice(0, back.indexOf(shared)).toReversed()]
}
