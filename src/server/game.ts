import { addComplication } from '../engine/complications.ts'
import { writeDebrief } from '../engine/debrief.ts'
import { parseAction } from '../engine/parser.ts'
import { isDangerous } from '../engine/score.ts'
import { playTurn, START, think, withoutTurn } from '../engine/state.ts'
import type { Debrief, Ending, FutureRecord, ParsedAction, TurnRecord, World } from '../engine/types.ts'
import type { Ask } from '../llm/types.ts'
import type { Film, ShotResult, View } from '../video/fastpan.ts'
import { ATTEMPTS, roomFor } from '../video/scenes.ts'

const MAX_GAMES = 50
const MAX_SEED = 999_999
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
}
export interface Game {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
  readonly futures: readonly FutureRecord[]
  readonly preview: Preview | null
  readonly ending: Ending | null
}
export interface GameDeps {
  readonly ask: Ask | null
  readonly film: Film
  /** The view after the intro clip. */
  readonly opening: () => Promise<View>
  readonly fastModel: string
  readonly debriefModel: string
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
interface Session {
  readonly game: Game
  readonly busy: boolean
  readonly pending: Pending | null
  /** One clip per turn played: the clip of the future the player took. */
  readonly shots: readonly Promise<ShotResult>[]
  /** One clip per future watched, taken or not. */
  readonly futureShots: readonly Promise<ShotResult>[]
  readonly debrief: Promise<Debrief> | null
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
  const reviewOf = (game: Game) => (game.ending ? writeDebrief(game.history, game.ending, deps.ask, deps.debriefModel, game.futures) : null)

  function start(): Game {
    const oldest = sessions.size >= MAX_GAMES ? sessions.keys().next().value : undefined
    if (oldest) sessions.delete(oldest)
    const game: Game = { id: crypto.randomUUID(), world: START, history: [], futures: [], preview: null, ending: null }
    sessions.set(game.id, { game, busy: false, pending: null, shots: [], futureShots: [], debrief: null, view: deps.opening() })
    return game
  }

  async function decide({ game, view, futureShots }: Session, input: string) {
    const { world, history, id } = game
    const [parsed, complication] = await Promise.all([
      parseAction(input, world, deps.ask, deps.fastModel),
      addComplication(input, world, deps.ask, deps.fastModel, deps.random),
    ])
    if (parsed.refusal !== 'none') throw new GameError(REFUSALS[parsed.refusal], 422)
    const free = withoutTurn(world, parsed.action, parsed.goes_to)
    if (free) throw new GameError(free, 422)
    const result = playTurn(world, parsed.action, complication, parsed.goes_to)
    const record: TurnRecord = {
      turn: result.world.turn, input, action: parsed.action, outcome: result.outcome, line: result.line,
      complication: complication?.text ?? null, clip: result.clip, after: result.world,
    }
    const number = futureShots.length + 1
    const preview: Preview = {
      number, input, outcome: result.outcome, line: result.line, complication: record.complication,
      dangerous: isDangerous(parsed.action, result.outcome, result.ending), after: result.world, ending: result.ending,
    }
    // The future starts from the frame the player is looking at now, so every future branches from the same present.
    const shot = view.then((last) => deps.film({
      clip: result.clip, room: roomFor(result.clip, result.world), attempt: parsed.visual || ATTEMPTS[parsed.action],
      complication: record.complication, seed: 1 + Math.floor(Math.random() * MAX_SEED), path: clipPath(id, number),
      smokeLevel: world.smoke_level, windowOpen: result.world.flags.window_open, view: last,
    }))
    const next: Game = { ...game, world: result.world, history: [...history, record], preview: null, ending: result.ending }
    return { preview, pending: { next, record }, shot }
  }

  function open(id: string): Session {
    const session = find(id)
    if (session.busy) throw new GameError('The future is still being filmed.', 409)
    if (session.game.ending) throw new GameError('This game is over.', 409)
    return session
  }

  /** Shows what would happen. The game itself does not change. */
  async function preview(id: string, input: string): Promise<Game> {
    const session = open(id)
    if (session.pending) throw new GameError('Decide on the future you are watching first.', 409)
    sessions.set(id, { ...session, busy: true })
    try {
      const { preview: seen, pending, shot } = await decide(session, input)
      const game: Game = { ...session.game, preview: seen }
      sessions.set(id, { ...session, game, pending, futureShots: [...session.futureShots, shot] })
      return game
    } catch (error) {
      sessions.set(id, session)
      throw error
    }
  }

  const watched = (preview: Preview, { action }: TurnRecord, at: number, choice: FutureRecord['choice'], turn: number | null): FutureRecord => ({
    number: preview.number, at, input: preview.input, action, outcome: preview.outcome,
    line: preview.line, dangerous: preview.dangerous, choice, turn,
  })

  function pendingOf(id: string): { readonly session: Session; readonly pending: Pending; readonly seen: Preview } {
    const session = open(id)
    const { pending, game: { preview: seen } } = session
    if (!pending || !seen) throw new GameError('There is no future to decide on. Propose an action first.', 409)
    return { session, pending, seen }
  }

  /** DO IT: the future the player watched becomes the present, with the outcome and the clip already made. */
  function commit(id: string): Game {
    const { session, pending: { next, record }, seen } = pendingOf(id)
    const future = watched(seen, record, session.game.world.time_left_sec, 'taken', record.turn)
    const game: Game = { ...next, futures: [...session.game.futures, future] }
    const shot = session.futureShots[seen.number - 1] as Promise<ShotResult>
    sessions.set(id, {
      ...session, game, pending: null, shots: [...session.shots, shot], debrief: reviewOf(game), view: shot.then(({ view }) => view),
    })
    return game
  }

  /** CHANGE MY MIND: the future is thrown away and the present goes on from the same frame, 5 seconds later. */
  function discard(id: string): Game {
    const { session, pending: { record }, seen } = pendingOf(id)
    const { world, ending } = think(session.game.world)
    const future = watched(seen, record, session.game.world.time_left_sec, 'discarded', null)
    const game: Game = { ...session.game, world, ending, preview: null, futures: [...session.game.futures, future] }
    sessions.set(id, { ...session, game, pending: null, debrief: reviewOf(game) })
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

  async function debrief(id: string): Promise<Debrief> {
    const { debrief: review } = find(id)
    if (!review) throw new GameError('The game is still going.', 409)
    return review
  }

  return { start, preview, commit, discard, clip, futureClip, debrief }
}
export type Games = ReturnType<typeof createGames>
