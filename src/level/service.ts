import type { Ask } from '../llm/types.ts'
import { MAX_FUTURES, refusalOf } from '../server/game.ts'
import type { Refused } from '../server/game.ts'
import type { Simulator } from '../video/types.ts'
import { PhotoError, readMove, writeStory } from './author.ts'
import type { Strategy, ThreeFutures } from '../engine/strategies.ts'
import { freeAnswer, isReady, playMove, solve, startOf, threeFrom } from './engine.ts'
import { CUE_MS } from '../video/fastpan.ts'
import { stillFrom } from '../video/ffmpeg.ts'
import { createLevelFilm } from './film.ts'
import type { LevelClip, LevelFilm, LevelView } from './film.ts'
import { matchMove } from './match.ts'
import { sceneFor, tapeOf } from './tapes.ts'
import type { Scene, Tape } from './tapes.ts'
import { introOf, MAX_TURNS, THINK_SECONDS } from './types.ts'
import type { LevelEnding, LevelWorld, Move, Story } from './types.ts'

const MAX_LEVELS = 20
const DETOUR_CHANCE = 0.35
const MAX_HINTS = 3

/** Open moves to press instead of typing: first those with a stored film, then the shortest way out. */
function hintsOf({ story, world, tape, futures }: Play): readonly string[] {
  const turnedDown = futures.filter(({ choice }) => choice === 'discarded').map(({ input }) => input)
  const way = solve(story, world)?.[0]
  const rank = (move: Move): number => (sceneFor(tape, move.id, world.done) ? 0 : 2) + (move === way ? 0 : 1)
  return story.moves
    .filter((move) => isReady(world, move) && freeAnswer(story, world, move) === null && !world.done.includes(move.id) && !turnedDown.includes(move.headline))
    .toSorted((a, b) => rank(a) - rank(b)).slice(0, MAX_HINTS).map(({ headline }) => headline)
}

export interface LevelDeps {
  readonly ask: Ask
  readonly camera: Simulator
  readonly authorModel: string
  readonly fastModel: string
  readonly clipsDir: string
  readonly seconds: number
  readonly timeoutMs: number
  /** How long a stored film waits before it appears. */
  readonly cueMs?: number
  readonly random?: () => number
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
  /** Played by the game itself, after SKIP TO REPORT. */
  readonly isAuto?: true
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
  /** unlived: one of the three futures that the player did not choose. */
  readonly choice: 'taken' | 'discarded' | 'unlived'
  readonly strategy: Strategy | null
  readonly turn: number | null
  /** What would have been left after it. */
  readonly after: { readonly time: number; readonly gauge: number }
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
  /** Set when the game proposed this future itself. */
  readonly strategy: Strategy | null
  /** What can be seen in the film, when it was watched in advance. */
  readonly seen: string | null
}
interface Play {
  readonly story: Story
  /** Films made in advance for this level, if there are any. */
  readonly tape: Tape | null
  /** The player's photos by place, as they were before anything was filmed. */
  readonly photos: Readonly<Record<string, Uint8Array>>
  /** THREE FUTURES can be used once in a game. */
  readonly three: ThreeFutures
  readonly world: LevelWorld
  readonly history: readonly LevelRecord[]
  readonly ending: LevelEnding | null
  /** The opening clip, then one per turn played. */
  readonly clips: readonly Promise<LevelClip>[]
  /** One clip per future watched, taken or not. */
  readonly futureClips: readonly Promise<LevelClip>[]
  readonly futures: readonly LevelFuture[]
  /** The futures the player is comparing, all from the same present. Empty while proposing. */
  readonly previews: readonly LevelPreview[]
  readonly refused: readonly Refused[]
  /** One per preview: the game as it would be after DO IT, with the clip already filmed. */
  readonly pending: readonly Play[]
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
    /** Short lines that light up before the game. */
    readonly intro: readonly string[]
    readonly goal: string
    readonly gauge: string
    readonly places: Readonly<Record<string, string>>
    readonly max_turns: number
    readonly world: LevelWorld
    readonly history: readonly LevelRecord[]
    readonly ending: LevelEnding | null
    readonly solution: readonly string[] | null
    readonly previews: readonly LevelPreview[]
    readonly refused: readonly Refused[]
    readonly futures: readonly LevelFuture[]
    readonly three: ThreeFutures
    /** Moves the player can press instead of typing. */
    readonly hints: readonly string[]
    /** True when its main films were made in advance. */
    readonly recorded: boolean
  } | null
}

export function createLevels(deps: LevelDeps) {
  const levels = new Map<string, Level>()
  const film: LevelFilm = createLevelFilm(deps.camera, deps.seconds, deps.timeoutMs)
  const random = deps.random ?? Math.random
  const clipPath = (id: string, name: string | number): string => `${deps.clipsDir}/${id}-${name}.mp4`

  const find = (id: string): Level => {
    const level = levels.get(id)
    if (!level) throw new LevelError('This level is gone. Make a new one.', 404)
    return level
  }

  /** Plays a stored film as if it were a shot, and goes on from its last frame. */
  async function playScene(tape: Tape, scene: Scene, view: LevelView, place: string): Promise<LevelClip> {
    const path = `${tape.dir}/${scene.file}.mp4`
    const [last] = await Promise.all([stillFrom(path, 'last'), new Promise((done) => setTimeout(done, deps.cueMs ?? CUE_MS))])
    return { path, view: { place, frames: { ...view.frames, [place]: new Uint8Array(last) }, visited: [...new Set([...view.visited, place])] } }
  }

  function open(id: string, story: Story, photos: readonly Uint8Array[], tape: Tape | null = null): Play {
    const world = startOf(story)
    const frames = Object.fromEntries(story.places.flatMap(({ id: place, photo }) => { const bytes = photos[photo - 1]; return bytes ? [[place, bytes]] : [] }))
    const view: LevelView = { place: world.place, frames, visited: [] }
    const live = () => film.opening(story, view, clipPath(id, 0))
    const scene = sceneFor(tape, null, [])
    const intro = tape && scene ? playScene(tape, scene, view, world.place).catch(live) : live()
    return { story, tape, photos: frames, three: 'ready', world, history: [], ending: null, clips: [intro], futureClips: [], futures: [], previews: [], refused: [], pending: [] }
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

  /** Makes room for a level and gives it an id. */
  function reserve(): string {
    const oldest = levels.size >= MAX_LEVELS ? levels.keys().next().value : undefined
    if (oldest) levels.delete(oldest)
    return crypto.randomUUID()
  }

  /** Starts a level whose story was written before. Its main films are stored, anything else is filmed now. */
  function start(story: Story, photos: readonly Uint8Array[]): LevelSummary {
    const id = reserve()
    levels.set(id, { state: 'ready', error: null, busy: false, play: open(id, story, photos, tapeOf(story)) })
    return summary(id)
  }

  /** Answers at once. The level is written in the background. */
  function create(photos: readonly Uint8Array[], idea: string): LevelSummary {
    const id = reserve()
    levels.set(id, { state: 'writing', error: null, busy: false, play: null })
    void write(id, photos, idea)
    return summary(id)
  }

  function summary(id: string): LevelSummary {
    const { state, error, play } = find(id)
    if (!play) return { id, state, error, game: null }
    const { story, world, history, ending, previews, refused, futures, three, tape } = play
    return {
      id, state, error,
      game: {
        title: story.title, premise: story.premise, intro: introOf(story), goal: story.goal, gauge: story.gauge, max_turns: MAX_TURNS, world, history, ending, previews, refused, futures, three, recorded: tape !== null,
        hints: ending ? [] : hintsOf(play),
        places: Object.fromEntries(story.places.map((place) => [place.id, place.name])),
        solution: ending ? (solve(story)?.map(({ headline }) => headline) ?? null) : null,
      },
    }
  }

  /** Reads one move and decides what would happen. Nothing is filmed and the game does not change. */
  async function judge(play: Play, input: string) {
    const { story, world, history, tape } = play
    const known = story.moves.find(({ headline }) => headline === input) ?? (tape && matchMove(input, story, world))
    const reading = known ? { move: known.id, refuse: false, attempt: known.attempt } : await readMove(input, story, world, history.map(({ line }) => line), deps.ask, deps.fastModel)
    if (reading.refuse) throw new LevelError('A real person here could not or should not do that. Choose something else.', 422)
    const move = story.moves.find(({ id: key }) => key === reading.move) ?? null
    // Filming "looks around" for a move this place does not have only confuses, so it costs nothing and is not filmed.
    if (!move) throw new LevelError('That is not possible here. Try something else.', 422)
    const free = freeAnswer(story, world, move)
    if (free) throw new LevelError(free, 422)
    return { input, reading, move, result: playMove(story, world, move) }
  }
  type Judged = Pick<Awaited<ReturnType<typeof judge>>, 'input' | 'move' | 'result'> & { readonly reading: { readonly attempt: string }; readonly strategy?: Strategy }

  /** Films one decided move from the frame the player is looking at, so every future branches from the same present. */
  function shoot(id: string, play: Play, { input, reading, move, result, strategy }: Judged, number: number) {
    const { story, world, history, clips, tape } = play
    const own = result.worked ? move.shows : move.shows_blocked
    const shown = result.ending === 'won' ? `${own}, then ${story.win_shows}` : result.ending === 'lost' ? story.lose_shows : own
    const before = clips.at(-1)
    if (!before) throw new Error('The level has no opening clip')
    const scene = result.worked ? sceneFor(tape, move.id, world.done) : null
    const live = ({ view }: LevelClip) => film.turn({ story, view, place: result.world.place, way: move.way, attempt: reading.attempt || move.attempt, arrives: move.arrives, result: shown, isLast: result.ending !== null, before: world.done, after: result.world.done, path: clipPath(id, `future-${number}`) })
    const clip = before.then((last) => tape && scene ? playScene(tape, scene, last.view, result.world.place).catch(() => live(last)) : live(last))
    const record: LevelRecord = { turn: result.world.turn, input, line: result.line, worked: result.worked, after: result.world }
    const preview: LevelPreview = { number, input, line: result.line, worked: result.worked, dangerous: !result.worked || result.ending === 'lost', after: result.world, ending: result.ending, strategy: strategy ?? null, seen: scene?.seen ?? null }
    const pending: Play = { ...play, three: play.three === 'choosing' ? 'used' : play.three, world: result.world, history: [...history, record], ending: result.ending, clips: [...clips, clip], previews: [], refused: [], pending: [] }
    return { preview, pending, clip }
  }

  /** Reads every move from the same world and films the ones that can be played, side by side. A refused one is reported alone. */
  async function decide(id: string, play: Play, inputs: readonly string[]): Promise<Play> {
    const answers = await Promise.all(inputs.map((input) => judge(play, input).then((option) => ({ input, option }), (error: unknown) => {
      if (error instanceof LevelError) return { input, error: error.message }
      throw error
    })))
    const { valid, refused } = answers.reduce<{ readonly valid: readonly Judged[]; readonly refused: readonly Refused[] }>((sorted, answer) => {
      if (!('option' in answer)) return { ...sorted, refused: [...sorted.refused, answer] }
      const same = sorted.valid.find(({ move }) => move.id === answer.option.move.id)
      return same ? { ...sorted, refused: [...sorted.refused, { input: answer.input, error: `Same future as "${same.input}". Choose something else.` }] } : { ...sorted, valid: [...sorted.valid, answer.option] }
    }, { valid: [], refused: [] })
    if (valid.length === 0) throw new LevelError(refusalOf(refused), 422)
    const shots = valid.map((option, index) => shoot(id, play, option, play.futureClips.length + 1 + index))
    return { ...play, futureClips: [...play.futureClips, ...shots.map(({ clip }) => clip)], previews: shots.map(({ preview }) => preview), refused, pending: shots.map(({ pending }) => pending) }
  }

  function playing(id: string): { readonly level: Level; readonly play: Play } {
    const level = find(id)
    if (!level.play) throw new LevelError('The level is not ready yet.', 409)
    if (level.busy) throw new LevelError('The future is still being filmed.', 409)
    if (level.play.ending) throw new LevelError('This game is over.', 409)
    return { level, play: level.play }
  }

  /** SEE THE FUTURE. */
  async function preview(id: string, options: string | readonly string[]): Promise<LevelSummary> {
    const { level, play } = playing(id)
    if (play.pending.length > 0) throw new LevelError('Decide on the future you are watching first.', 409)
    const inputs = typeof options === 'string' ? [options] : options
    if (inputs.length === 0 || inputs.length > MAX_FUTURES) throw new LevelError(`Propose 1 to ${MAX_FUTURES} actions.`, 422)
    levels.set(id, { ...level, busy: true })
    try {
      const decided = await decide(id, play, inputs)
      if (find(id).play?.ending) throw new LevelError('This game is over.', 409)
      levels.set(id, { ...level, play: decided })
      return summary(id)
    } catch (error) {
      if (!find(id).play?.ending) levels.set(id, level)
      throw error
    }
  }

  /** SHOW ME THREE FUTURES: one move for each strategy, decided by the rules and filmed at once. The game does not change yet. */
  function foresee(id: string): LevelSummary {
    const { level, play } = playing(id)
    if (play.pending.length > 0) throw new LevelError('Decide on the future you are watching first.', 409)
    if (play.three !== 'ready') throw new LevelError('You have already used your three futures.', 409)
    const { story, world } = play
    const found = threeFrom(story, world)
    if (found.length < MAX_FUTURES) throw new LevelError('There are not three ways to act from here. Keep it for another moment.', 409)
    const choosing: Play = { ...play, three: 'choosing' }
    const shots = found.map(({ strategy, move }, index) => shoot(id, choosing, {
      input: move.headline, move, strategy, reading: { attempt: move.attempt }, result: playMove(story, world, move),
    }, play.futureClips.length + 1 + index))
    levels.set(id, { ...level, play: { ...choosing, futureClips: [...play.futureClips, ...shots.map(({ clip }) => clip)], previews: shots.map(({ preview: seen }) => seen), refused: [], pending: shots.map(({ pending }) => pending) } })
    return summary(id)
  }

  function deciding(id: string) {
    const { level, play } = playing(id)
    if (play.pending.length === 0 || play.previews.length === 0) throw new LevelError('There is no future to decide on. Propose an action first.', 409)
    return { level, play }
  }
  const watched = (seen: LevelPreview, at: number, choice: LevelFuture['choice'], turn: number | null): LevelFuture =>
    ({ number: seen.number, at, input: seen.input, line: seen.line, dangerous: seen.dangerous, choice, strategy: seen.strategy, turn, after: { time: seen.after.time, gauge: seen.after.gauge } })
  /** Every future watched in this turn and not taken, for the log and the report. */
  const turnedDown = (play: Play, taken: number | null): readonly LevelFuture[] =>
    play.previews.filter(({ number }) => number !== taken).map((seen) => watched(seen, play.world.time, seen.strategy ? 'unlived' : 'discarded', null))

  /** DO IT on one future: it becomes the present, with the clip already filmed. The others are turned down. */
  function commit(id: string, number?: number): LevelSummary {
    const { level, play } = deciding(id)
    if (number === undefined && play.previews.length > 1) throw new LevelError('Choose which future to do.', 409)
    const index = number === undefined ? 0 : play.previews.findIndex((seen) => seen.number === number)
    const seen = play.previews[index]
    const pending = play.pending[index]
    if (!seen || !pending) throw new LevelError('No such future to do.', 404)
    const futures = [...play.futures, ...turnedDown(play, seen.number), watched(seen, play.world.time, 'taken', pending.world.turn)]
    levels.set(id, { ...level, play: { ...pending, futureClips: play.futureClips, futures } })
    return summary(id)
  }

  /** CHANGE MY MIND: every future is thrown away. The present goes on from the same frame, a little later. */
  function discard(id: string): LevelSummary {
    const { level, play } = deciding(id)
    if (play.three === 'choosing') throw new LevelError('Choose one of the three futures. The other two will never happen.', 409)
    const time = Math.max(0, play.world.time - THINK_SECONDS)
    levels.set(id, {
      ...level,
      play: { ...play, world: { ...play.world, time }, ending: time === 0 ? 'lost' : null, previews: [], refused: [], pending: [], futures: [...play.futures, ...turnedDown(play, null)] },
    })
    return summary(id)
  }

  /** One turn played by the game itself: mostly the way out, now and then any other open move. Nothing is filmed. */
  function autoTurn(play: Play): Play {
    const { story, world, history, futures } = play
    const open = story.moves.filter((move) => freeAnswer(story, world, move) === null && !world.done.includes(move.id))
    const way = solve(story, world)?.[0]
    const any = open[Math.floor(random() * open.length)]
    const chosen = (way && random() >= DETOUR_CHANCE ? way : any) ?? way ?? null
    const options = [...open.filter((move) => move !== chosen).slice(0, MAX_FUTURES - 1), ...(chosen ? [chosen] : [])]
    const result = playMove(story, world, chosen)
    const record: LevelRecord = { turn: result.world.turn, input: chosen?.headline ?? 'Wait', line: result.line, worked: result.worked, after: result.world, isAuto: true }
    const seen = options.map((move, index): LevelFuture => {
      const { world: after, worked, line, ending } = playMove(story, world, move)
      return { number: futures.length + 1 + index, at: world.time, input: move.headline, line, dangerous: !worked || ending === 'lost', choice: move === chosen ? 'taken' : 'discarded', strategy: null, turn: move === chosen ? after.turn : null, after: { time: after.time, gauge: after.gauge } }
    })
    return { ...play, world: result.world, history: [...history, record], ending: result.ending, futures: [...futures, ...seen] }
  }

  /** SKIP TO REPORT: the game plays the rest at once, by the same rules. */
  function finish(id: string): LevelSummary {
    // It may be pressed while a move is still being read. That move is dropped.
    const level = find(id)
    const { play } = level
    if (!play) throw new LevelError('The level is not ready yet.', 409)
    if (play.ending) throw new LevelError('This game is over.', 409)
    const played = (now: Play): Play => (now.ending ? now : played(autoTurn(now)))
    levels.set(id, { ...level, busy: false, play: played({ ...play, previews: [], refused: [], pending: [], three: 'used' }) })
    return summary(id)
  }

  /** A picture of a turn for the report: from its film, from a stored film, or the photo of the place. */
  async function still(id: string, turn: number): Promise<Uint8Array> {
    const { play } = find(id)
    const record = play?.history[turn - 1]
    if (!play || !record) throw new LevelError('No such turn.', 404)
    const before = play.history[turn - 2]?.after.done ?? []
    const move = play.story.moves.find(({ id: key }) => record.worked && record.after.done.includes(key) && !before.includes(key))
    const scene = move ? sceneFor(play.tape, move.id, before) : null
    const path = (await play.clips[turn])?.path ?? (play.tape && scene ? `${play.tape.dir}/${scene.file}.mp4` : null)
    const frame = path ? await stillFrom(path, 'last').catch(() => null) : null
    return frame ? new Uint8Array(frame) : photo(id, record.after.place)
  }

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

  /** The photo of a place, shown while a clip is being filmed. */
  function photo(id: string, place: string): Uint8Array {
    const found = find(id).play?.photos[place]
    if (!found) throw new LevelError('No such photo.', 404)
    return found
  }

  /** The last frame of the present, which every future starts from. */
  async function now(id: string): Promise<Uint8Array> {
    const play = find(id).play
    const view = (await play?.clips.at(-1))?.view
    const frame = view?.frames[view.place]
    if (!frame) throw new LevelError('No such picture.', 404)
    return frame
  }

  return { create, start, summary, photo, now, still, foresee, preview, commit, discard, finish, clip, futureClip }
}
export type Levels = ReturnType<typeof createLevels>
