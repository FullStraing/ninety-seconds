import type { Mark } from './Timeline.tsx'

interface Watched {
  readonly number: number
  readonly at: number
  readonly input: string
  readonly choice: 'taken' | 'discarded' | 'unlived'
  readonly turn: number | null
}

/** The futures of a game as points on the clock: lived ones by how they went, the others as branches that end. */
export const marksOf = (futures: readonly Watched[], workedOn: ReadonlyMap<number, boolean>): readonly Mark[] =>
  futures.map(({ number, at, input, choice, turn }) => ({
    key: String(number), at, text: input,
    kind: choice !== 'taken' || turn === null ? 'lost' : workedOn.get(turn) ? 'good' : 'bad',
  }))
