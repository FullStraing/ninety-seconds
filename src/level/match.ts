import { freeAnswer } from './engine.ts'
import type { LevelWorld, Move, Story } from './types.ts'

const SMALL = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'out', 'your', 'you', 'then', 'that', 'this', 'its', 'through', 'before'])
const MIN_SHARED = 2
const STEM = 5

const wordsOf = (text: string): ReadonlySet<string> =>
  new Set((text.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((word) => !SMALL.has(word)).map((word) => word.slice(0, STEM)))

/** Reads a plain request without a model. Null when it is not clear, and then Claude reads it. */
export function matchMove(input: string, story: Story, world: LevelWorld): Move | null {
  const asked = wordsOf(input)
  if (/\b(not|never|don'?t)\b/i.test(input)) return null
  const scored = story.moves
    .filter((move) => freeAnswer(story, world, move) === null)
    .map((move) => ({ move, shared: [...wordsOf(`${move.headline} ${move.does}`)].filter((word) => asked.has(word)).length }))
    .sort((a, b) => b.shared - a.shared)
  const [best, second] = scored
  const isClear = best !== undefined && (best.shared >= MIN_SHARED || (asked.size > 0 && best.shared === asked.size))
  return isClear && best.shared > (second?.shared ?? 0) ? best.move : null
}
