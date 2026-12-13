import type { Ending, FutureRecord, TurnRecord, World } from '../engine/types.ts'
import type { Preview, Refused } from '../server/game.ts'
import type { ThreeFutures } from '../engine/strategies.ts'
import type { LevelSummary } from '../level/service.ts'
import { createStoredGames } from '../server/stored.ts'
import { clipOf } from '../video/scenes.ts'

export interface GameView {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
  readonly futures: readonly FutureRecord[]
  /** The futures the player is comparing, not yet taken. Empty while proposing. */
  readonly previews: readonly Preview[]
  /** Options proposed with them that were not filmed, each with its reason. */
  readonly refused: readonly Refused[]
  readonly three: ThreeFutures
  readonly ending: Ending | null
}
export type { Preview, Refused }
export interface ClipView {
  readonly source: 'live' | 'fallback'
  readonly url: string
  readonly poster: string
}

/** The web edition has no server: the same rules run in the browser and the clips are stored ones. */
export const IS_WEB_EDITION = import.meta.env.MODE === 'web'

async function call<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('The game server does not answer. Is it running?') })
  const answer = (await response.json().catch(() => null)) as { data?: T; error?: string } | null
  if (!response.ok || answer?.data === undefined) throw new Error(answer?.error ?? 'Something went wrong. Try again.')
  return answer.data
}

/** Waits until the poster can be painted. A missing poster must not hold up the game. */
export async function loadPoster(url: string): Promise<void> {
  const image = new Image()
  image.src = url
  await image.decode().catch(() => undefined)
}

interface GameApi {
  readonly startGame: () => Promise<GameView>
  /** One action, or up to 3 filmed side by side from the same frame. */
  readonly seeFuture: (id: string, texts: readonly string[]) => Promise<GameView>
  /** SHOW ME THREE FUTURES, once in a game. */
  readonly seeThree: (id: string) => Promise<GameView>
  /** DO IT on the future with this number. */
  readonly doIt: (id: string, number: number) => Promise<GameView>
  readonly changeMind: (id: string) => Promise<GameView>
  readonly getFutureClip: (id: string, future: number) => Promise<ClipView>
  /** SKIP TO REPORT: the rest of the game is played at once. */
  readonly finishGame: (id: string) => Promise<GameView>
}

const server: GameApi = {
  startGame: () => call('/api/games', {}),
  seeFuture: (id, texts) => call(`/api/games/${id}/futures`, { texts }),
  seeThree: (id) => call(`/api/games/${id}/three`, {}),
  doIt: (id, number) => call(`/api/games/${id}/commit`, { number }),
  changeMind: (id) => call(`/api/games/${id}/discard`, {}),
  getFutureClip: (id, future) => call(`/api/games/${id}/futures/${future}`),
  finishGame: (id) => call(`/api/games/${id}/finish`, {}),
}

function inBrowser(): GameApi {
  const games = createStoredGames()
  return {
    startGame: async () => games.start(),
    seeFuture: (id, texts) => games.preview(id, texts),
    seeThree: async (id) => games.three(id),
    doIt: async (id, number) => games.commit(id, number),
    changeMind: async (id) => games.discard(id),
    getFutureClip: async (id, future) => {
      const { path } = await games.futureClip(id, future)
      return { source: 'fallback', url: path, poster: path.replace('/clips/', '/posters/').replace(/mp4$/, 'jpg') }
    },
    finishGame: async (id) => games.finish(id),
  }
}

export const { startGame, seeFuture, seeThree, doIt, changeMind, getFutureClip, finishGame } = IS_WEB_EDITION ? inBrowser() : server

/** A picture of a turn for the report. */
export const gameStill = ({ id, history }: GameView, record: TurnRecord): string =>
  IS_WEB_EDITION ? `/posters/${clipOf(history, record)}.jpg` : `/api/games/${id}/stills/${record.turn}`

export type { LevelSummary }
export interface LevelClipView {
  readonly url: string | null
  readonly poster: string | null
}
export const createLevel = (photos: readonly string[], idea: string): Promise<LevelSummary> => call('/api/levels', { photos, idea })
/** A level whose story was written before. Its clips are filmed now. */
export const startExample = (name: string): Promise<LevelSummary> => call(`/api/examples/${name}`, {})
export const levelPhoto = (id: string, place: string): string => `/api/levels/${id}/photos/${place}`
/** The frame the three futures start from. The turn keeps the browser from showing an older one. */
export const levelNow = (id: string, turn: number): string => `/api/levels/${id}/now?turn=${turn}`
export const seeThreeLevel = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}/three`, {})
export const getLevel = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}`)
export const seeLevelFuture = (id: string, texts: readonly string[]): Promise<LevelSummary> => call(`/api/levels/${id}/futures`, { texts })
export const doLevelFuture = (id: string, number: number): Promise<LevelSummary> => call(`/api/levels/${id}/commit`, { number })
export const dropLevelFuture = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}/discard`, {})
export const finishLevel = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}/finish`, {})
export const levelStill = (id: string, turn: number): string => `/api/levels/${id}/stills/${turn}`
export const getLevelClip = (id: string, turn: number): Promise<LevelClipView> => call(`/api/levels/${id}/clips/${turn}`)
export const getLevelFutureClip = (id: string, future: number): Promise<LevelClipView> => call(`/api/levels/${id}/futures/${future}`)
