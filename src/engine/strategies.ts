import { playTurn, withoutTurn } from './state.ts'
import type { TurnResult } from './state.ts'
import type { Action, Place, World } from './types.ts'

/** THREE FUTURES: three different ways to act from the same moment. */
export const STRATEGIES = ['fast', 'safe', 'creative'] as const
export type Strategy = (typeof STRATEGIES)[number]
export const STRATEGY_LABELS: Record<Strategy, string> = { fast: 'FAST AND RISKY', safe: 'SLOW AND SAFE', creative: 'CREATIVE' }
/** ready: not used yet. choosing: the player is looking at them. used: gone for the rest of the game. */
export type ThreeFutures = 'ready' | 'choosing' | 'used'

/** The trade-off. Running saves seconds and costs air, staying low saves air and costs seconds. */
const PACE: Record<Strategy, { readonly seconds: number; readonly smoke: number }> = {
  fast: { seconds: -5, smoke: 1.5 },
  safe: { seconds: 10, smoke: 0.5 },
  creative: { seconds: 5, smoke: 1 },
}

interface Idea {
  readonly action: Action
  readonly goesTo: Place
  readonly headline: string
  /** The attempt as FastPAN2 has to film it. */
  readonly attempt: string
  readonly when?: (world: World) => boolean
}
export interface Candidate extends Omit<Idea, 'when'> {
  readonly strategy: Strategy
  readonly result: TurnResult
}

const isOutside = ({ location }: World): boolean => location === 'balcony'
const isInside = (world: World): boolean => !isOutside(world)
const canClimb = ({ location, flags }: World): boolean => (location === 'balcony' ? flags.called_rescue : flags.window_open)

/** In order of preference. The first one that is possible and not done yet is proposed. */
const IDEAS: Record<Strategy, readonly Idea[]> = {
  fast: [
    { action: 'break_window', goesTo: 'window', headline: 'Smash the window with the chair', attempt: 'grabs the wooden chair with both hands and swings it hard at the window' },
    { action: 'go_window', goesTo: 'none', headline: 'Climb out right now', attempt: 'climbs quickly out of the window', when: canClimb },
    { action: 'call_rescue', goesTo: 'bedroom', headline: 'Run back inside for the phone', attempt: 'runs to the window and grabs the phone from the windowsill' },
    { action: 'go_bedroom', goesTo: 'none', headline: 'Run back to the bedroom', attempt: 'runs through the smoke to the bedroom' },
    { action: 'go_bathroom', goesTo: 'none', headline: 'Run to the bathroom', attempt: 'runs through the smoke to the bathroom' },
  ],
  safe: [
    { action: 'seal_door', goesTo: 'none', headline: 'Seal the gap under the door with a blanket', attempt: 'pulls the grey blanket off the bed and carries it to the door' },
    { action: 'shout_help', goesTo: 'none', headline: 'Keep down at the railing and shout for help', attempt: 'crouches at the railing and shouts to the street', when: isOutside },
    { action: 'go_bathroom', goesTo: 'none', headline: 'Crawl low to the bathroom', attempt: 'crawls on hands and knees under the smoke', when: isInside },
    { action: 'go_bedroom', goesTo: 'none', headline: 'Crawl low back to the bedroom', attempt: 'crawls on hands and knees under the smoke', when: isInside },
    { action: 'crawl_low', goesTo: 'none', headline: 'Stay flat on the floor', attempt: 'lies down flat and breathes close to the floor' },
  ],
  creative: [
    { action: 'signal_window', goesTo: 'window', headline: 'Flash your phone light at the street', attempt: 'picks up the phone from the windowsill and switches on its bright white flashlight', when: isInside },
    { action: 'signal_window', goesTo: 'none', headline: 'Wave a bed sheet over the railing', attempt: 'waves a white bed sheet over the railing', when: isOutside },
    { action: 'wet_towel', goesTo: 'bathroom', headline: 'Soak a towel and block the smoke with it', attempt: 'soaks a towel and presses it against the bottom of the door' },
    { action: 'call_rescue', goesTo: 'bedroom', headline: 'Call for help and leave the phone on speaker', attempt: 'dials a phone and puts it down on the bed' },
    { action: 'crawl_low', goesTo: 'none', headline: 'Lie down and follow the clean air', attempt: 'lies down and moves along the floor' },
    { action: 'wait', goesTo: 'none', headline: 'Stop and listen for the fire crew', attempt: 'stands still and listens' },
  ],
}

/** One possible action for each strategy, with its outcome decided by the same rules as any turn. The world stays as it is. */
export function candidatesFrom(world: World): readonly Candidate[] {
  return STRATEGIES.reduce<readonly Candidate[]>((found, strategy) => {
    const idea = IDEAS[strategy].find(({ action, goesTo, when }) =>
      !found.some((other) => other.action === action) && (when?.(world) ?? true) && withoutTurn(world, action, goesTo) === null)
    if (!idea) return found
    const { action, goesTo, headline, attempt } = idea
    return [...found, { strategy, action, goesTo, headline, attempt, result: playTurn(world, action, null, goesTo, PACE[strategy]) }]
  }, [])
}

interface Hint {
  readonly action: Action
  readonly text: string
  readonly when: (world: World) => boolean
}
/** Moves worth trying, in plain words the parser knows. The front door is the tempting one. */
const HINTS: readonly Hint[] = [
  { action: 'go_window', text: 'Wait for the ladder', when: (world) => isOutside(world) && world.flags.called_rescue },
  { action: 'shout_help', text: 'Shout for help', when: (world) => isOutside(world) && !world.flags.called_rescue },
  { action: 'go_bedroom', text: 'Go back to the bedroom', when: ({ location }) => ['hallway', 'kitchen_door', 'bathroom'].includes(location) },
  { action: 'call_rescue', text: 'Call 911', when: isInside },
  { action: 'go_window', text: 'Climb out to the balcony', when: ({ location, flags }) => location === 'window' && flags.window_open },
  { action: 'seal_door', text: 'Seal the gap under the door', when: isInside },
  { action: 'break_window', text: 'Smash the window with the chair', when: isInside },
  { action: 'signal_window', text: 'Wave your phone light at the window', when: isInside },
  { action: 'go_front_door', text: 'Run out through the front door', when: isInside },
]
export const MAX_HINTS = 3
/** What the player can press instead of typing. Moves with a stored film come first: they are the sharpest and the fastest. */
export function hintsFrom(world: World, seen: readonly string[], hasFilm: (action: Action) => boolean): readonly string[] {
  const open = HINTS.filter(({ action, text, when }) => when(world) && !seen.includes(text) && withoutTurn(world, action) === null)
  return [...open.filter(({ action }) => hasFilm(action)), ...open.filter(({ action }) => !hasFilm(action))].slice(0, MAX_HINTS).map(({ text }) => text)
}

/** The action behind a hint. A pressed hint needs nobody to read it. */
export const actionOfHint = (input: string): Action | null => HINTS.find(({ text }) => text === input)?.action ?? null

/** Mistakes people make. SKIP TO REPORT makes one now and then, so no two reports are the same. */
export const MISTAKES: readonly Action[] = ['go_front_door', 'wait', 'go_kitchen', 'use_elevator']
