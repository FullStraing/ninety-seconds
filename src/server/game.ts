import { randomInt, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { addComplication } from '../engine/complications.ts'
import { writeDebrief } from '../engine/debrief.ts'
import { parseAction } from '../engine/parser.ts'
import { playTurn, START } from '../engine/state.ts'
import type { Debrief, Ending, TurnRecord, World } from '../engine/types.ts'
import type { Ask } from '../llm/types.ts'
import type { Film, ShotResult } from '../video/fastpan.ts'
import { ATTEMPTS, sceneFor } from '../video/scenes.ts'

const MAX_GAMES = 50

export interface Game {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
  readonly ending: Ending | null
}
export interface GameDeps {
  readonly ask: Ask | null
  readonly film: Film
  readonly fastModel: string
  readonly debriefModel: string
  readonly clipsDir: string
  readonly random?: () => number
}
export class GameError extends Error {
  readonly status: 404 | 409
  constructor(message: string, status: 404 | 409) {
    super(message)
    this.status = status
  }
}

interface Session {
  readonly game: Game
  readonly busy: boolean
  readonly shots: readonly Promise<ShotResult>[]
  readonly debrief: Promise<Debrief> | null
}

/** Keeps the games in memory and runs a turn: read the text, decide, then film. */
export function createGames(deps: GameDeps) {
  const sessions = new Map<string, Session>()

  const find = (id: string): Session => {
    const session = sessions.get(id)
    if (!session) throw new GameError('This game is gone. Start a new one.', 404)
    return session
  }
  const clipPath = (id: string, turn: number): string => join(deps.clipsDir, `${id}-${turn}.mp4`)

  function start(): Game {
    const oldest = sessions.size >= MAX_GAMES ? sessions.keys().next().value : undefined
    if (oldest) sessions.delete(oldest)
    const game: Game = { id: randomUUID(), world: START, history: [], ending: null }
    sessions.set(game.id, { game, busy: false, shots: [], debrief: null })
    return game
  }

  async function decide({ world, history, id }: Game, input: string) {
    const [parsed, complication] = await Promise.all([
      parseAction(input, world, deps.ask, deps.fastModel),
      addComplication(input, world, deps.ask, deps.fastModel, deps.random),
    ])
    const result = playTurn(world, parsed.action, complication)
    const record: TurnRecord = {
      turn: result.world.turn, input, action: parsed.action, outcome: result.outcome, line: result.line,
      complication: complication?.text ?? null, clip: result.clip, after: result.world,
    }
    const game: Game = { id, world: result.world, history: [...history, record], ending: result.ending }
    const shot = deps.film({
      clip: result.clip, scene: sceneFor(result.clip, result.world), attempt: parsed.visual || ATTEMPTS[parsed.action],
      complication: record.complication, seed: randomInt(1, 1_000_000), path: clipPath(id, record.turn),
    })
    return { game, shot }
  }

  async function play(id: string, input: string): Promise<Game> {
    const session = find(id)
    if (session.busy) throw new GameError('Your last move is still playing out.', 409)
    if (session.game.ending) throw new GameError('This game is over.', 409)
    sessions.set(id, { ...session, busy: true })
    try {
      const { game, shot } = await decide(session.game, input)
      const debrief = game.ending ? writeDebrief(game.history, game.ending, deps.ask, deps.debriefModel) : null
      sessions.set(id, { game, busy: false, shots: [...session.shots, shot], debrief })
      return game
    } catch (error) {
      sessions.set(id, session)
      throw error
    }
  }

  /** Waits for the turn's clip and says which file to show. */
  async function clip(id: string, turn: number): Promise<{ readonly source: ShotResult; readonly path: string }> {
    const { game, shots } = find(id)
    const record = game.history[turn - 1]
    const shot = shots[turn - 1]
    if (!record || !shot) throw new GameError('No such turn.', 404)
    const source = await shot
    return { source, path: source === 'live' ? clipPath(id, turn) : `public/clips/${record.clip}.mp4` }
  }

  async function debrief(id: string): Promise<Debrief> {
    const { debrief: review } = find(id)
    if (!review) throw new GameError('The game is still going.', 409)
    return review
  }

  return { start, play, clip, debrief }
}
export type Games = ReturnType<typeof createGames>
