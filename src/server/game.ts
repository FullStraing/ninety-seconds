import { addComplication } from '../engine/complications.ts'
import { writeDebrief } from '../engine/debrief.ts'
import { parseAction } from '../engine/parser.ts'
import { playTurn, START, withoutTurn } from '../engine/state.ts'
import type { Debrief, Ending, ParsedAction, TurnRecord, World } from '../engine/types.ts'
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

export interface Game {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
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

interface Session {
  readonly game: Game
  readonly busy: boolean
  readonly shots: readonly Promise<ShotResult>[]
  readonly debrief: Promise<Debrief> | null
  /** Ends with what the player saw last, so the next clip can start there. */
  readonly view: Promise<View>
}

/** Runs on the server, and in the browser for the web edition, so it uses no Node modules.
 * Keeps the games in memory and runs a turn: read the text, decide, then film. */
export function createGames(deps: GameDeps) {
  const sessions = new Map<string, Session>()

  const find = (id: string): Session => {
    const session = sessions.get(id)
    if (!session) throw new GameError('This game is gone. Start a new one.', 404)
    return session
  }
  const clipPath = (id: string, turn: number): string => `${deps.clipsDir}/${id}-${turn}.mp4`

  function start(): Game {
    const oldest = sessions.size >= MAX_GAMES ? sessions.keys().next().value : undefined
    if (oldest) sessions.delete(oldest)
    const game: Game = { id: crypto.randomUUID(), world: START, history: [], ending: null }
    sessions.set(game.id, { game, busy: false, shots: [], debrief: null, view: deps.opening() })
    return game
  }

  async function decide({ game: { world, history, id }, view }: Session, input: string) {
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
    const game: Game = { id, world: result.world, history: [...history, record], ending: result.ending }
    const shot = view.then((last) => deps.film({
      clip: result.clip, room: roomFor(result.clip, result.world), attempt: parsed.visual || ATTEMPTS[parsed.action],
      complication: record.complication, seed: 1 + Math.floor(Math.random() * MAX_SEED), path: clipPath(id, record.turn),
      smokeLevel: world.smoke_level, windowOpen: result.world.flags.window_open, view: last,
    }))
    return { game, shot }
  }

  async function play(id: string, input: string): Promise<Game> {
    const session = find(id)
    if (session.busy) throw new GameError('Your last move is still playing out.', 409)
    if (session.game.ending) throw new GameError('This game is over.', 409)
    sessions.set(id, { ...session, busy: true })
    try {
      const { game, shot } = await decide(session, input)
      const debrief = game.ending ? writeDebrief(game.history, game.ending, deps.ask, deps.debriefModel) : null
      sessions.set(id, { game, busy: false, shots: [...session.shots, shot], debrief, view: shot.then(({ view }) => view) })
      return game
    } catch (error) {
      sessions.set(id, session)
      throw error
    }
  }

  /** Waits for the turn's clip and says which file to show. */
  async function clip(id: string, turn: number): Promise<ShotResult> {
    const shot = find(id).shots[turn - 1]
    if (!shot) throw new GameError('No such turn.', 404)
    return shot
  }

  async function debrief(id: string): Promise<Debrief> {
    const { debrief: review } = find(id)
    if (!review) throw new GameError('The game is still going.', 409)
    return review
  }

  return { start, play, clip, debrief }
}
export type Games = ReturnType<typeof createGames>
