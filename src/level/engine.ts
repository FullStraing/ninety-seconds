import { STRATEGIES } from '../engine/strategies.ts'
import type { Strategy } from '../engine/strategies.ts'
import { DRAIN, MAX_PLACES, MAX_TURNS, TURN_SECONDS } from './types.ts'
import type { LevelEnding, LevelWorld, Move, Story } from './types.ts'

const MAX_COST = 25
const DELAY = { min: -5, max: 20 } as const
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
const SHORTEST_SOLUTION = 3
/** The best way through has to leave the player one turn for a mistake. */
const LONGEST_SOLUTION = MAX_TURNS - 1

export interface LevelTurn {
  readonly world: LevelWorld
  readonly worked: boolean
  readonly line: string
  readonly ending: LevelEnding | null
}

export const startOf = (story: Story): LevelWorld =>
  ({ turn: 0, time: MAX_TURNS * TURN_SECONDS, gauge: 100, place: story.places[0]?.id ?? '', done: [] })

export const isReady = (world: LevelWorld, move: Move): boolean => move.needs.every((id) => world.done.includes(id))

/** Why a move takes no decision: it is done already, or its place is elsewhere. */
export function freeAnswer(story: Story, world: LevelWorld, move: Move): string | null {
  if (world.done.includes(move.id) && (move.moves_to === null || move.moves_to === world.place)) return 'Already done. Choose something else.'
  if (move.place === world.place) return null
  return `You cannot do that from here. Go to this place first: ${story.places.find(({ id }) => id === move.place)?.name ?? move.place}.`
}

/** The only place where a level changes. A null move is one the story does not know: it costs a turn and changes nothing. */
export function playMove(story: Story, world: LevelWorld, move: Move | null): LevelTurn {
  const worked = move !== null && isReady(world, move)
  const next: LevelWorld = {
    turn: world.turn + 1,
    time: Math.max(0, world.time - TURN_SECONDS - clamp(move?.delay ?? 0, DELAY.min, DELAY.max)),
    gauge: Math.max(0, Math.round(world.gauge - DRAIN - clamp(move?.cost ?? 0, 0, MAX_COST))),
    place: worked && move.moves_to ? move.moves_to : world.place,
    done: worked ? [...new Set([...world.done, move.id, ...(move.unlocks ? [move.unlocks] : [])])] : world.done,
  }
  const won = next.gauge > 0 && story.win.every((id) => next.done.includes(id))
  const ending = won ? 'won' : next.gauge <= 0 || next.time <= 0 ? 'lost' : null
  const line = !move ? 'That changes nothing.' : worked ? move.success : move.blocked
  return { world: next, worked, line: ending === 'won' ? `${line} ${story.win_line}` : ending === 'lost' ? story.lose_line : line, ending }
}

/** The shortest way to win, and of those the one that leaves the most of the gauge, or null when the story cannot be won. */
export function solve(story: Story, from: LevelWorld = startOf(story)): readonly Move[] | null {
  let front: readonly { readonly world: LevelWorld; readonly path: readonly Move[] }[] = [{ world: from, path: [] }]
  for (let depth = 0; depth < MAX_TURNS; depth += 1) {
    const seen = new Set<string>()
    const next = front.flatMap(({ world, path }) => story.moves
      .filter((move) => freeAnswer(story, world, move) === null && isReady(world, move))
      .map((move) => ({ ...playMove(story, world, move), path: [...path, move] })))
    const won = next.filter(({ ending }) => ending === 'won').toSorted((a, b) => b.world.gauge - a.world.gauge)[0]
    if (won) return won.path
    front = next.filter(({ world, ending }) => {
      const key = JSON.stringify([world.place, [...world.done].sort(), world.gauge, world.time])
      return ending === null && !seen.has(key) && Boolean(seen.add(key))
    })
  }
  return null
}

export interface LevelCandidate {
  readonly strategy: Strategy
  readonly move: Move
}
/** One move that can work right now for each strategy. Where a strategy has none, another open move fills in. */
export function threeFrom(story: Story, world: LevelWorld): readonly LevelCandidate[] {
  const open = story.moves.filter((move) => freeAnswer(story, world, move) === null && isReady(world, move) && !world.done.includes(move.id))
  const own = STRATEGIES.flatMap((strategy) => open.filter((move) => move.strategy === strategy).slice(0, 1))
  const spare = open.filter((move) => !own.includes(move))
  const missing = STRATEGIES.filter((strategy) => !own.some((move) => move.strategy === strategy))
  const filled = missing.flatMap((strategy, index) => { const move = spare[index]; return move ? [{ strategy, move }] : [] })
  return [...own.map((move) => ({ strategy: move.strategy, move })), ...filled].sort((a, b) => STRATEGIES.indexOf(a.strategy) - STRATEGIES.indexOf(b.strategy))
}

/** True until a move that stops the danger has worked. */
export const isDangerOn = (story: Story, done: readonly string[]): boolean => !story.moves.some(({ id, stops_danger }) => stops_danger && done.includes(id))

/** What a story should have for THREE FUTURES. Worth one more try, but the game can be played without it. */
export function wishesOf(story: Story): readonly string[] {
  const offered = new Set(threeFrom(story, startOf(story)).map(({ move }) => move.strategy))
  return offered.size < STRATEGIES.length ? ['The first place needs three moves that work from the start: one fast, one safe and one creative.'] : []
}

/** What makes a story unplayable. Claude gets this list and one more try. */
export function problemsOf(story: Story, usable: readonly number[]): readonly string[] {
  const places = story.places.map(({ id }) => id)
  const pictures = story.places.map(({ photo }) => photo)
  const moves = story.moves.map(({ id }) => id)
  const unknown = [
    ...story.moves.flatMap(({ place, moves_to }) => [place, ...(moves_to ? [moves_to] : [])]).filter((id) => !places.includes(id)).map((id) => `Unknown place "${id}".`),
    ...(places[0] === story.danger_at ? [] : ['danger_at must be the first place.']),
    ...[...story.win, ...story.moves.flatMap(({ needs, unlocks }) => [...needs, ...(unlocks ? [unlocks] : [])])].filter((id) => !moves.includes(id)).map((id) => `Unknown move "${id}".`),
  ]
  const shape = [
    ...(places.length >= 1 && places.length <= MAX_PLACES ? [] : [`There must be 1 to ${MAX_PLACES} places.`]),
    ...(pictures.every((photo) => usable.includes(photo)) && new Set(pictures).size === pictures.length ? [] : [`Every place needs its own photo out of ${usable.join(', ')}.`]),
    ...(new Set(places).size === places.length && new Set(moves).size === moves.length ? [] : ['Ids must be unique.']),
    ...(story.moves.length >= 6 ? [] : ['Write at least 6 moves.']),
    ...(/time/i.test(story.gauge) ? ['gauge must not be about time: time is counted separately.'] : []),
    ...(story.win.length > 0 ? [] : ['win is empty.']),
  ]
  if (unknown.length + shape.length > 0) return [...shape, ...unknown]
  const path = solve(story)
  if (!path) return [`The game cannot be won: no order of moves reaches win within ${MAX_TURNS} turns with the gauge above 0.`]
  if (path.length > LONGEST_SOLUTION) return [`The shortest solution takes ${path.length} turns. It must take ${SHORTEST_SOLUTION} to ${LONGEST_SOLUTION}.`]
  if (places.length > 1 && new Set(path.map(({ place }) => place)).size < 2) return ['The solution stays in one place. It must lead through at least two, for a physical reason.']
  return path.length < SHORTEST_SOLUTION ? [`The game can be won in ${path.length} turns. It must take at least ${SHORTEST_SOLUTION}.`] : []
}
