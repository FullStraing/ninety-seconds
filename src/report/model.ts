import type { AdviceId } from './advice.ts'

export type Verdict = 'good' | 'risky' | 'bad'
export interface ReportStep {
  readonly turn: number
  readonly input: string
  readonly line: string
  readonly verdict: Verdict
  /** Where the player was after it. */
  readonly place: string
  /** Seconds left and the gauge, before and after. */
  readonly before: Level
  readonly after: Level
  readonly isAuto: boolean
  readonly topic: AdviceId | null
  readonly picture: string
}
export interface Level {
  readonly time: number
  readonly gauge: number
}
/** A future that was seen and never happened. */
export interface Unlived {
  readonly input: string
  readonly from: Level
  readonly after: Level
  readonly isBad: boolean
}
export interface ReportPart {
  readonly label: string
  readonly points: number
  readonly max: number
}
export interface Report {
  readonly isWon: boolean
  readonly stamp: string
  readonly score: number
  readonly parts: readonly ReportPart[]
  readonly gauge: string
  readonly maxTime: number
  readonly steps: readonly ReportStep[]
  readonly unlived: readonly Unlived[]
  /** The shortest way that works, by the same rules. */
  readonly best: readonly string[]
  readonly isSmoke: boolean
}

export const FULL_GAUGE = 100

/** The gauge on the clock: flat while the player thinks, then down with each move. */
export function curveOf({ steps, maxTime }: Pick<Report, 'steps' | 'maxTime'>): readonly Level[] {
  return [{ time: maxTime, gauge: FULL_GAUGE }, ...steps.flatMap(({ before, after }) => [before, after])]
}

/** The move that took the most of the gauge. Null when no move stands out. */
export function costliestOf(steps: readonly ReportStep[]): ReportStep | null {
  if (steps.length < 2) return null
  const loss = ({ before, after }: ReportStep): number => before.gauge - after.gauge
  return steps.reduce((worst, step) => (loss(step) > loss(worst) ? step : worst))
}

export interface Lesson {
  readonly id: AdviceId
  /** The move it is about, if there is one. */
  readonly turn: number | null
  readonly isMistake: boolean
}
const ALWAYS: readonly AdviceId[] = ['two_ways', 'low', 'call', 'close', 'signal']
const LESSONS = 4

/** Advice for this game: first what went wrong, then what went well, then what everybody should know. */
export function lessonsOf(steps: readonly ReportStep[]): readonly Lesson[] {
  const own = [...steps.filter(({ verdict }) => verdict !== 'good'), ...steps.filter(({ verdict }) => verdict === 'good')]
    .flatMap(({ topic, turn, verdict }): readonly Lesson[] => (topic ? [{ id: topic, turn, isMistake: verdict !== 'good' }] : []))
  const general = ALWAYS.map((id): Lesson => ({ id, turn: null, isMistake: false }))
  return [...own, ...general].filter(({ id }, index, all) => all.findIndex((other) => other.id === id) === index).slice(0, LESSONS)
}
