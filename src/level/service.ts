import type { Ask } from '../llm/types.ts'
import type { Simulator } from '../video/types.ts'
import { PhotoError, readMove, writeStory } from './author.ts'
import { freeAnswer, playMove, solve, startOf } from './engine.ts'
import { createLevelFilm } from './film.ts'
import type { LevelClip, LevelFilm, LevelView } from './film.ts'
import { MAX_TURNS, THINK_SECONDS } from './types.ts'
import type { LevelEnding, LevelWorld, Story } from './types.ts'

const MAX_LEVELS = 20

export interface LevelDeps {
  readonly ask: Ask
  readonly camera: Simulator
  readonly authorModel: string
  readonly fastModel: string
  readonly clipsDir: string
  readonly seconds: number
  readonly timeoutMs: number
}
export class LevelError extends Error {
  readonly status: 404 | 409 | 422
  constructor(message: string, status: 404 | 409 | 422) {
    super(message)
    this.status = status
  }
}

export interface LevelRecord {
  readonly turn: number
  readonly input: string
  readonly line: string
  readonly worked: boolean
  readonly after: LevelWorld
}
/** A future the player watched. Taken ones became a turn, discarded ones cost thinking time. */
export interface LevelFuture {
  readonly number: number
  /** Seconds left when the player watched it. */
  readonly at: number
  readonly input: string
  readonly line: string
  /** It would not have worked, or it would have lost the game. */
  readonly dangerous: boolean
  readonly choice: 'taken' | 'discarded'
  readonly turn: number | null
}
/** The future the player is watching. Nothing in it has happened yet. */
export interface LevelPreview {
  readonly number: number
  readonly input: string
  readonly line: string
  readonly worked: boolean
  readonly dangerous: boolean
  readonly after: LevelWorld
  readonly ending: LevelEnding | null
}
interface Play {
  readonly story: Story
  readonly world: LevelWorld
  readonly history: readonly LevelRecord[]
  readonly ending: LevelEnding | null
  /** The opening clip, then one per turn played. */
  readonly clips: readonly Promise<LevelClip>[]
  /** One clip per future watched, taken or not. */
  readonly futureClips: readonly Promise<LevelClip>[]
  readonly futures: readonly LevelFuture[]
  readonly preview: LevelPreview | null
  /** The game as it would be after DO IT, with the clip already filmed. */
  readonly pending: Play | null
}
interface Level {
  readonly state: 'writing' | 'ready' | 'failed'
  readonly error: string | null
  readonly busy: boolean
  readonly play: Play | null
}
/** What the player may see. The rules and the solution stay on the server until the game is over. */
export interface LevelSummary {
  readonly id: string
  readonly state: Level['state']
  readonly error: string | null
  readonly game: {
    readonly title: string
    readonly premise: string
    readonly goal: string
    readonly gauge: string
    readonly places: Readonly<Record<string, string>>
    readonly max_turns: number
    readonly world: LevelWorld
    readonly history: readonly LevelRecord[]
    readonly ending: LevelEnding | null
    readonly solution: readonly string[] | null
    readonly preview: LevelPreview | null
    readonly futures: readonly LevelFuture[]
  } | null
}

export function createLevels(deps: LevelDeps) {
  const levels = new Map<string, Level>()
  const film: LevelFilm = createLevelFilm(deps.camera, deps.seconds, deps.timeoutMs)
  const clipPath = (id: string, name: string | number): string => `${deps.clipsDir}/${id}-${name}.mp4`

  const find = (id: string): Level => {
    const level = levels.get(id)
    if (!level) throw new LevelError('This level is gone. Make a new one.', 404)
    return level
  }

  function open(id: string, story: Story, photos: readonly Uint8Array[]): Play {
    const world = startOf(story)
    const frames = Object.fromEntries(story.places.flatMap(({ id: place, photo }) => { const bytes = photos[photo - 1]; return bytes ? [[place, bytes]] : [] }))
    const view: LevelView = { place: world.place, frames, visited: [] }
    const intro = film.opening(story, view, clipPath(id, 0))
    return { story, world, history: [], ending: null, clips: [intro], futureClips: [], futures: [], preview: null, pending: null }
  }

  async function write(id: string, photos: readonly Uint8Array[], idea: string): Promise<void> {
    try {
      const story = await writeStory(photos, idea, deps.ask, deps.authorModel)
      levels.set(id, { state: 'ready', error: null, busy: false, play: open(id, story, photos) })
    } catch (error) {
      console.warn(`Level not made: ${String(error)}`)
      const message = error instanceof PhotoError ? error.message : 'Claude could not finish this level. Try again.'
      levels.set(id, { state: 'failed', error: message, busy: false, play: null })
    }
  }

  /** Answers at once. The level is written in the background. */
  function create(photos: readonly Uint8Array[], idea: string): LevelSummary {
    const oldest = levels.size >= MAX_LEVELS ? levels.keys().next().value : undefined
    if (oldest) levels.delete(oldest)
    const id = crypto.randomUUID()
    levels.set(id, { state: 'writing', error: null, busy: false, play: null })
    void write(id, photos, idea)
    return summary(id)
  }

  function summary(id: string): LevelSummary {
    const { state, error, play } = find(id)
    if (!play) return { id, state, error, game: null }
    const { story, world, history, ending, preview, futures } = play
    return {
      id, state, error,
      game: {
        title: story.title, premise: story.premise, goal: story.goal, gauge: story.gauge, max_turns: MAX_TURNS, world, history, ending, preview, futures,
        places: Object.fromEntries(story.places.map((place) => [place.id, place.name])),
        solution: ending ? (solve(story)?.map(({ does }) => does) ?? null) : null,
      },
    }
  }

  /** Reads the move, decides it and films it from the frame the player is looking at. The game does not change yet. */
  async function decide(id: string, play: Play, input: string): Promise<Play> {
    const { story, world, history, clips, futureClips } = play
    const reading = await readMove(input, story, world, history.map(({ line }) => line), deps.ask, deps.fastModel)
    if (reading.refuse) throw new LevelError('A real person here could not or should not do that. Choose something else.', 422)
    const move = story.moves.find(({ id: key }) => key === reading.move) ?? null
    const free = move && freeAnswer(story, world, move)
    if (free) throw new LevelError(free, 422)
    const result = playMove(story, world, move, reading.other_line)
    const own = !move ? 'looks around, and nothing changes' : result.worked ? move.shows : move.shows_blocked
    const shown = result.ending === 'won' ? `${own}, then ${story.win_shows}` : result.ending === 'lost' ? story.lose_shows : own
    const before = clips.at(-1)
    if (!before) throw new Error('The level has no opening clip')
    const number = futureClips.length + 1
    // Every future starts from the present, so two futures watched in a row branch from the same frame.
    const clip = before.then(({ view }) => film.turn({ story, view, place: result.world.place, way: move?.way ?? null, attempt: reading.attempt || move?.attempt || 'looks around', result: shown, isLast: result.ending !== null, before: world.done, after: result.world.done, path: clipPath(id, `future-${number}`) }))
    const record: LevelRecord = { turn: result.world.turn, input, line: result.line, worked: result.worked, after: result.world }
    const preview: LevelPreview = { number, input, line: result.line, worked: result.worked, dangerous: !result.worked || result.ending === 'lost', after: result.world, ending: result.ending }
    const pending: Play = { ...play, world: result.world, history: [...history, record], ending: result.ending, clips: [...clips, clip], preview: null, pending: null }
    return { ...play, futureClips: [...futureClips, clip], preview, pending }
  }

  function playing(id: string): { readonly level: Level; readonly play: Play } {
    const level = find(id)
    if (!level.play) throw new LevelError('The level is not ready yet.', 409)
    if (level.busy) throw new LevelError('The future is still being filmed.', 409)
    if (level.play.ending) throw new LevelError('This game is over.', 409)
    return { level, play: level.play }
  }

  /** SEE THE FUTURE. */
  async function preview(id: string, input: string): Promise<LevelSummary> {
    const { level, play } = playing(id)
    if (play.pending) throw new LevelError('Decide on the future you are watching first.', 409)
    levels.set(id, { ...level, busy: true })
    try {
      levels.set(id, { ...level, play: await decide(id, play, input) })
      return summary(id)
    } catch (error) {
      levels.set(id, level)
      throw error
    }
  }

  function decided(id: string, choose: (play: Play, pending: Play, seen: LevelPreview) => Play): LevelSummary {
    const { level, play } = playing(id)
    const { pending, preview: seen } = play
    if (!pending || !seen) throw new LevelError('There is no future to decide on. Propose an action first.', 409)
    levels.set(id, { ...level, play: choose(play, pending, seen) })
    return summary(id)
  }
  const watched = (seen: LevelPreview, at: number, choice: LevelFuture['choice'], turn: number | null): LevelFuture =>
    ({ number: seen.number, at, input: seen.input, line: seen.line, dangerous: seen.dangerous, choice, turn })

  /** DO IT: the future becomes the present, with the clip already filmed. */
  const commit = (id: string): LevelSummary => decided(id, (play, pending, seen) =>
    ({ ...pending, futureClips: play.futureClips, futures: [...play.futures, watched(seen, play.world.time, 'taken', pending.world.turn)] }))

  /** CHANGE MY MIND: the future is thrown away. The present goes on from the same frame, a little later. */
  const discard = (id: string): LevelSummary => decided(id, (play, _pending, seen) => {
    const time = Math.max(0, play.world.time - THINK_SECONDS)
    return {
      ...play, world: { ...play.world, time }, ending: time === 0 ? 'lost' : null, preview: null, pending: null,
      futures: [...play.futures, watched(seen, play.world.time, 'discarded', null)],
    }
  })

  async function futureClip(id: string, number: number): Promise<LevelClip> {
    const found = find(id).play?.futureClips[number - 1]
    if (!found) throw new LevelError('No such future.', 404)
    return found
  }

  async function clip(id: string, index: number): Promise<LevelClip> {
    const found = find(id).play?.clips[index]
    if (!found) throw new LevelError('No such clip.', 404)
    return found
  }

  return { create, summary, preview, commit, discard, clip, futureClip }
}
export type Levels = ReturnType<typeof createLevels>
