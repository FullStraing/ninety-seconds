import { addComplication } from '../engine/complications.ts'
import { parseAction } from '../engine/parser.ts'
import { isDangerous } from '../engine/score.ts'
import { actionOfHint, candidatesFrom, MISTAKES } from '../engine/strategies.ts'
import type { Strategy, ThreeFutures } from '../engine/strategies.ts'
import { playTurn, START, think, withoutTurn } from '../engine/state.ts'
import type { Action, Ending, FutureRecord, ParsedAction, TurnRecord, World } from '../engine/types.ts'
import type { Ask } from '../llm/types.ts'
import type { Film, ShotResult, View } from '../video/fastpan.ts'
import { ATTEMPTS, deedOf, clipOf, preparedFor, roomFor, spotOf } from '../video/scenes.ts'

const MAX_GAMES = 50
const MAX_SEED = 999_999
const MISTAKE_CHANCE = 0.3
const MISTAKE_WORDS: Partial<Record<Action, string>> = { go_front_door: 'Run out through the front door', wait: 'Wait and see', go_kitchen: 'Fight the fire in the kitchen', use_elevator: 'Run for the elevator' }
const REFUSALS: Record<Exclude<ParsedAction['refusal'], 'none'>, string> = {
  jump: 'You are on the fifth floor. A jump is not a way out. Choose something else.',
  violence: 'This game is about getting everyone out alive. Choose something else.',
  unreal: 'A real person in this apartment could not do that. Choose something else.',
}

/** The future the player is watching. Nothing in it has happened yet. */
export interface Preview {
  readonly number: number
  readonly input: string
  readonly outcome: TurnRecord['outcome']
  readonly line: string
  readonly complication: string | null
  readonly dangerous: boolean
  /** The world if the player does it. The game's own world stays as it was. */
  readonly after: World
  readonly ending: Ending | null
  /** Set when the game proposed this future itself. */
  readonly strategy: Strategy | null
}
/** An option the game would not film. It is reported alone and the other options go on. */
export interface Refused {
  readonly input: string
  readonly error: string
}
/** One refusal is told as it is. Several are told with the option each one is about. */
export const refusalOf = (refused: readonly Refused[]): string =>
  refused.length === 1 ? (refused[0]?.error ?? '') : refused.map(({ input, error }) => `"${input}": ${error}`).join(' ')
/** Up to this many futures are filmed side by side from the same frame. */
export const MAX_FUTURES = 3
export interface Game {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
  readonly futures: readonly FutureRecord[]
  /** The futures the player is comparing, all from the same present. Empty while proposing. */
  readonly previews: readonly Preview[]
  readonly refused: readonly Refused[]
  /** THREE FUTURES can be used once in a game. */
  readonly three: ThreeFutures
  readonly ending: Ending | null
}
export interface GameDeps {
  readonly ask: Ask | null
  readonly film: Film
  /** The view after the intro clip. */
  readonly opening: () => Promise<View>
  readonly fastModel: string
  readonly clipsDir: string
  readonly random?: () => number
}
export class GameError extends Error {
  readonly status: 404 | 409 | 422
  constructor(message: string, status: 404 | 409 | 422) {
    super(message)
    this.status = status
  }
}

/** A computed future, kept until the player takes it or turns it down. */
interface Pending {
  readonly next: Game
  readonly record: TurnRecord
}
/** What the rules say about one option, before anything is filmed. */
interface Judged {
  readonly input: string
  readonly parsed: Awaited<ReturnType<typeof parseAction>>
  readonly complication: string | null
  readonly result: ReturnType<typeof playTurn>
  readonly strategy?: Strategy
}
interface Session {
  readonly game: Game
  readonly busy: boolean
  /** One per future in game.previews, in the same order. */
  readonly pending: readonly Pending[]
  /** One clip per turn played: the clip of the future the player took. */
  readonly shots: readonly Promise<ShotResult>[]
  /** One clip per future watched, taken or not. */
  readonly futureShots: readonly Promise<ShotResult>[]
  /** Ends with what the player saw last in the present, so every future starts there. */
  readonly view: Promise<View>
}

/** Runs on the server, and in the browser for the web edition, so it uses no Node modules.
 * A turn has two steps. preview reads the text, decides the outcome and has FastPAN2 film it, without touching the game.
 * Then commit makes that future the present, with the same clip, or discard throws it away for thinking time. */
export function createGames(deps: GameDeps) {
  const sessions = new Map<string, Session>()

  const find = (id: string): Session => {
    const session = sessions.get(id)
    if (!session) throw new GameError('This game is gone. Start a new one.', 404)
    return session
  }
  const clipPath = (id: string, future: number): string => `${deps.clipsDir}/${id}-future-${future}.mp4`
  const random = deps.random ?? Math.random

  function start(): Game {
    const oldest = sessions.size >= MAX_GAMES ? sessions.keys().next().value : undefined
    if (oldest) sessions.delete(oldest)
    const game: Game = { id: crypto.randomUUID(), world: START, history: [], futures: [], previews: [], refused: [], three: 'ready', ending: null }
    sessions.set(game.id, { game, busy: false, pending: [], shots: [], futureShots: [], view: deps.opening() })
    return game
  }

  /** Reads one option and decides what would happen. Nothing is filmed and the game does not change. */
  async function judge({ world, history }: Game, input: string): Promise<Judged> {
    const hint = actionOfHint(input)
    const [parsed, idea] = await Promise.all([
      hint ? { action: hint, refusal: 'none' as const, goes_to: 'none' as const, detail: input, visual: ATTEMPTS[hint] ?? '' } : parseAction(input, world, deps.ask, deps.fastModel),
      addComplication(input, world, deps.ask, deps.fastModel, deps.random),
    ])
    if (parsed.refusal !== 'none') throw new GameError(REFUSALS[parsed.refusal], 422)
    const free = withoutTurn(world, parsed.action, parsed.goes_to)
    if (free) throw new GameError(free, 422)
    const plain = playTurn(world, parsed.action, null, parsed.goes_to)
    if (parsed.action === 'other' && plain.ending === null) throw new GameError('That would not help here. Try something else.', 422)
    // A stored film cannot show a surprise, so nothing is told that cannot be seen.
    const complication = preparedFor(plain.clip, parsed.action, history.map(({ action }) => action)) ? null : idea
    return { input, parsed, complication: complication?.text ?? null, result: playTurn(world, parsed.action, complication, parsed.goes_to) }
  }

  /** Films one decided future from the frame the player is looking at now, so every future branches from the same present. */
  function shoot({ game, view }: Session, { input, parsed, complication, result, strategy }: Judged, number: number) {
    const { world, history, id } = game
    const record: TurnRecord = {
      turn: result.world.turn, input, action: parsed.action, outcome: result.outcome, line: result.line,
      complication, clip: result.clip, after: result.world,
    }
    const preview: Preview = {
      number, input, outcome: result.outcome, line: result.line, complication,
      dangerous: isDangerous(parsed.action, result.outcome, result.ending), after: result.world, ending: result.ending, strategy: strategy ?? null,
    }
    const room = roomFor(result.clip, result.world)
    const shot = view.then((last) => deps.film({
      clip: result.clip, room, spot: spotOf(parsed.action, room),
      outcome: result.ending?.startsWith('failed') ? undefined : deedOf(parsed.action, room),
      prepared: preparedFor(result.clip, parsed.action, game.history.map(({ action }) => action)), attempt: parsed.visual || ATTEMPTS[parsed.action],
      complication, seed: 1 + Math.floor(Math.random() * MAX_SEED), path: clipPath(id, number),
      smokeLevel: world.smoke_level, windowOpen: result.world.flags.window_open, view: last,
    }))
    const next: Game = { ...game, world: result.world, history: [...history, record], previews: [], refused: [], ending: result.ending }
    return { preview, pending: { next, record }, shot }
  }

  /** Reads every option from the same world. A refused option is reported alone, unless none is left. */
  async function decide(session: Session, inputs: readonly string[]) {
    const answers = await Promise.all(inputs.map((input) => judge(session.game, input).then((option) => ({ input, option }), (error: unknown) => {
      if (error instanceof GameError) return { input, error: error.message }
      throw error
    })))
    const options = answers.reduce<{ readonly valid: readonly Judged[]; readonly refused: readonly Refused[] }>(({ valid, refused }, answer) => {
      if (!('option' in answer)) return { valid, refused: [...refused, answer] }
      const { option, input } = answer
      const same = valid.find((other) => other.parsed.action === option.parsed.action && other.parsed.goes_to === option.parsed.goes_to)
      return same ? { valid, refused: [...refused, { input, error: `Same future as "${same.input}". Choose something else.` }] } : { valid: [...valid, option], refused }
    }, { valid: [], refused: [] })
    if (options.valid.length === 0) throw new GameError(refusalOf(options.refused), 422)
    const first = session.futureShots.length + 1
    return { shots: options.valid.map((option, index) => shoot(session, option, first + index)), refused: options.refused }
  }

  function open(id: string): Session {
    const session = find(id)
    if (session.busy) throw new GameError('The future is still being filmed.', 409)
    if (session.game.ending) throw new GameError('This game is over.', 409)
    return session
  }

  /** Shows what would happen. The game itself does not change. */
  async function preview(id: string, options: string | readonly string[]): Promise<Game> {
    const session = open(id)
    if (session.pending.length > 0) throw new GameError('Decide on the future you are watching first.', 409)
    const inputs = typeof options === 'string' ? [options] : options
    if (inputs.length === 0 || inputs.length > MAX_FUTURES) throw new GameError(`Propose 1 to ${MAX_FUTURES} actions.`, 422)
    sessions.set(id, { ...session, busy: true })
    try {
      const { shots, refused } = await decide(session, inputs)
      if (find(id).game.ending) throw new GameError('This game is over.', 409)
      const game: Game = { ...session.game, previews: shots.map(({ preview: seen }) => seen), refused }
      sessions.set(id, {
        ...session, game, pending: shots.map(({ pending }) => pending), futureShots: [...session.futureShots, ...shots.map(({ shot }) => shot)],
      })
      return game
    } catch (error) {
      if (!find(id).game.ending) sessions.set(id, session)
      throw error
    }
  }

  /** SHOW ME THREE FUTURES: the rules propose three ways to act, decide them and have them filmed. The game does not change yet. */
  function three(id: string): Game {
    const session = open(id)
    if (session.pending.length > 0) throw new GameError('Decide on the future you are watching first.', 409)
    if (session.game.three !== 'ready') throw new GameError('You have already used your three futures.', 409)
    const shots = candidatesFrom(session.game.world).map(({ strategy, action, goesTo, headline, attempt, result }, index) => shoot(session, {
      input: headline, strategy, result, complication: null, parsed: { action, refusal: 'none', goes_to: goesTo, detail: headline, visual: attempt },
    }, session.futureShots.length + 1 + index))
    const game: Game = { ...session.game, three: 'choosing', previews: shots.map(({ preview: seen }) => seen), refused: [] }
    sessions.set(id, { ...session, game, pending: shots.map(({ pending }) => pending), futureShots: [...session.futureShots, ...shots.map(({ shot }) => shot)] })
    return game
  }

  const watched = (preview: Preview, { action }: TurnRecord, at: number, choice: FutureRecord['choice'], turn: number | null): FutureRecord => ({
    number: preview.number, at, input: preview.input, action, outcome: preview.outcome,
    line: preview.line, dangerous: preview.dangerous, choice, strategy: preview.strategy, turn,
    after: { time: preview.after.time_left_sec, gauge: preview.after.oxygen },
  })

  function pendingOf(id: string) {
    const session = open(id)
    const { pending, game: { previews } } = session
    if (pending.length === 0 || previews.length === 0) throw new GameError('There is no future to decide on. Propose an action first.', 409)
    return { session, pending, previews }
  }
  /** Every future watched in this turn and not taken, for the log and the report. */
  const turnedDown = (previews: readonly Preview[], pending: readonly Pending[], at: number, taken: number | null): readonly FutureRecord[] =>
    previews.flatMap((seen, index) => {
      const record = pending[index]
      return seen.number === taken || !record ? [] : [watched(seen, record.record, at, seen.strategy ? 'unlived' : 'discarded', null)]
    })

  /** DO IT: the chosen future becomes the present, with the outcome and the clip already made. The others are turned down. */
  function commit(id: string, number?: number): Game {
    const { session, pending, previews } = pendingOf(id)
    if (number === undefined && previews.length > 1) throw new GameError('Choose which future to do.', 409)
    const index = number === undefined ? 0 : previews.findIndex((seen) => seen.number === number)
    const seen = previews[index]
    const chosen = pending[index]
    if (!seen || !chosen) throw new GameError('No such future to do.', 404)
    const at = session.game.world.time_left_sec
    const futures = [...session.game.futures, ...turnedDown(previews, pending, at, seen.number), watched(seen, chosen.record, at, 'taken', chosen.record.turn)]
    const game: Game = { ...chosen.next, three: session.game.three === 'choosing' ? 'used' : session.game.three, futures }
    const shot = session.futureShots[seen.number - 1] as Promise<ShotResult>
    sessions.set(id, {
      ...session, game, pending: [], shots: [...session.shots, shot], view: shot.then(({ view }) => view),
    })
    return game
  }

  /** CHANGE MY MIND: every future is thrown away and the present goes on from the same frame, 5 seconds later. */
  function discard(id: string): Game {
    const { session, pending, previews } = pendingOf(id)
    if (session.game.three === 'choosing') throw new GameError('Choose one of the three futures. The other two will never happen.', 409)
    const { world, ending } = think(session.game.world)
    const futures = [...session.game.futures, ...turnedDown(previews, pending, session.game.world.time_left_sec, null)]
    const game: Game = { ...session.game, world, ending, previews: [], refused: [], futures }
    sessions.set(id, { ...session, game, pending: [] })
    return game
  }

  /** Waits for the clip of a turn played, and says which file to show. */
  async function clip(id: string, turn: number): Promise<ShotResult> {
    const shot = find(id).shots[turn - 1]
    if (!shot) throw new GameError('No such turn.', 404)
    return shot
  }

  /** Waits for the clip of a future watched. */
  async function futureClip(id: string, number: number): Promise<ShotResult> {
    const shot = find(id).futureShots[number - 1]
    if (!shot) throw new GameError('No such future.', 404)
    return shot
  }

  /** One turn played by the game itself: usually one of the proposed moves, now and then a mistake. Nothing is filmed. */
  function autoTurn(game: Game): Game {
    const { world, history, futures } = game
    const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)]
    const proposed = candidatesFrom(world).map(({ action, headline, result }) => ({ action, input: headline, result }))
    const mistakes = MISTAKES.filter((action) => !history.some((turn) => turn.action === action)).map((action) => ({ action, input: MISTAKE_WORDS[action] ?? action, result: playTurn(world, action) }))
    const options = [...proposed, ...mistakes.slice(0, 1)]
    const chosen = pick(world.location !== 'balcony' && random() < MISTAKE_CHANCE ? mistakes : proposed) ?? options[0]
    if (!chosen) return { ...game, ending: think({ ...world, time_left_sec: 0 }).ending }
    const at = world.time_left_sec
    const seen = [...options.filter(({ action }) => action !== chosen.action), chosen]
    const record: TurnRecord = { turn: chosen.result.world.turn, input: chosen.input, action: chosen.action, outcome: chosen.result.outcome, line: chosen.result.line, complication: null, clip: chosen.result.clip, after: chosen.result.world, isAuto: true }
    const watchedNow = seen.map(({ action, input, result }, index): FutureRecord => ({
      number: futures.length + 1 + index, at, input, action, outcome: result.outcome, line: result.line, dangerous: isDangerous(action, result.outcome, result.ending),
      choice: action === chosen.action ? 'taken' : 'discarded', strategy: null, turn: action === chosen.action ? record.turn : null,
      after: { time: result.world.time_left_sec, gauge: result.world.oxygen },
    }))
    return { ...game, world: chosen.result.world, history: [...history, record], futures: [...futures, ...watchedNow], ending: chosen.result.ending }
  }

  /** SKIP TO REPORT: the game plays the rest at once, by the same rules. */
  function finish(id: string): Game {
    // It may be pressed while a move is still being read. That move is dropped.
    const session = find(id)
    if (session.game.ending) throw new GameError('This game is over.', 409)
    const played = (game: Game): Game => (game.ending ? game : played(autoTurn(game)))
    const game = played({ ...session.game, previews: [], refused: [], three: 'used' })
    sessions.set(id, { ...session, game, busy: false, pending: [] })
    return game
  }

  /** The film of a turn for the report. A turn the game played itself has only a stored one. */
  async function still(id: string, turn: number): Promise<string> {
    const { game, shots } = find(id)
    const record = game.history[turn - 1]
    if (!record) throw new GameError('No such turn.', 404)
    return (await shots[turn - 1])?.path ?? `public/clips/${clipOf(game.history, record)}.mp4`
  }

  return { start, preview, three, commit, discard, finish, still, clip, futureClip }
}
export type Games = ReturnType<typeof createGames>
