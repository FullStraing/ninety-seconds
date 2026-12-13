import type { Debrief, Ending, FutureRecord, TurnRecord, World } from '../engine/types.ts'
import type { Preview } from '../server/game.ts'
import type { LevelSummary } from '../level/service.ts'
import { createStoredGames } from '../server/stored.ts'

export interface GameView {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
  readonly futures: readonly FutureRecord[]
  /** The future the player is watching, not yet taken. */
  readonly preview: Preview | null
  readonly ending: Ending | null
}
export type { Preview }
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
  readonly seeFuture: (id: string, text: string) => Promise<GameView>
  readonly doIt: (id: string) => Promise<GameView>
  readonly changeMind: (id: string) => Promise<GameView>
  readonly getFutureClip: (id: string, future: number) => Promise<ClipView>
  readonly getDebrief: (id: string) => Promise<Debrief>
}

const server: GameApi = {
  startGame: () => call('/api/games', {}),
  seeFuture: (id, text) => call(`/api/games/${id}/futures`, { text }),
  doIt: (id) => call(`/api/games/${id}/commit`, {}),
  changeMind: (id) => call(`/api/games/${id}/discard`, {}),
  getFutureClip: (id, future) => call(`/api/games/${id}/futures/${future}`),
  getDebrief: (id) => call(`/api/games/${id}/debrief`),
}

function inBrowser(): GameApi {
  const games = createStoredGames()
  return {
    startGame: async () => games.start(),
    seeFuture: (id, text) => games.preview(id, text),
    doIt: async (id) => games.commit(id),
    changeMind: async (id) => games.discard(id),
    getFutureClip: async (id, future) => {
      const { path } = await games.futureClip(id, future)
      return { source: 'fallback', url: path, poster: path.replace('/clips/', '/posters/').replace(/mp4$/, 'jpg') }
    },
    getDebrief: (id) => games.debrief(id),
  }
}

export const { startGame, seeFuture, doIt, changeMind, getFutureClip, getDebrief } = IS_WEB_EDITION ? inBrowser() : server

export type { LevelSummary }
export interface LevelClipView {
  readonly url: string | null
  readonly poster: string | null
}
export const createLevel = (photos: readonly string[], idea: string): Promise<LevelSummary> => call('/api/levels', { photos, idea })
export const getLevel = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}`)
export const seeLevelFuture = (id: string, text: string): Promise<LevelSummary> => call(`/api/levels/${id}/futures`, { text })
export const doLevelFuture = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}/commit`, {})
export const dropLevelFuture = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}/discard`, {})
export const getLevelClip = (id: string, turn: number): Promise<LevelClipView> => call(`/api/levels/${id}/clips/${turn}`)
export const getLevelFutureClip = (id: string, future: number): Promise<LevelClipView> => call(`/api/levels/${id}/futures/${future}`)
