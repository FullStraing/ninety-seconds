import type { Debrief, Ending, TurnRecord, World } from '../engine/types.ts'
import type { LevelSummary } from '../level/service.ts'
import { createStoredGames } from '../server/stored.ts'

export interface GameView {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
  readonly ending: Ending | null
}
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
  readonly sendMove: (id: string, text: string) => Promise<GameView>
  readonly getClip: (id: string, turn: number) => Promise<ClipView>
  readonly getDebrief: (id: string) => Promise<Debrief>
}

const server: GameApi = {
  startGame: () => call('/api/games', {}),
  sendMove: (id, text) => call(`/api/games/${id}/turns`, { text }),
  getClip: (id, turn) => call(`/api/games/${id}/clips/${turn}`),
  getDebrief: (id) => call(`/api/games/${id}/debrief`),
}

function inBrowser(): GameApi {
  const games = createStoredGames()
  return {
    startGame: async () => games.start(),
    sendMove: (id, text) => games.play(id, text),
    getClip: async (id, turn) => {
      const { path } = await games.clip(id, turn)
      return { source: 'fallback', url: path, poster: path.replace('/clips/', '/posters/').replace(/mp4$/, 'jpg') }
    },
    getDebrief: (id) => games.debrief(id),
  }
}

export const { startGame, sendMove, getClip, getDebrief } = IS_WEB_EDITION ? inBrowser() : server

export type { LevelSummary }
export interface LevelClipView {
  readonly url: string | null
  readonly poster: string | null
}
export const createLevel = (photos: readonly string[], idea: string): Promise<LevelSummary> => call('/api/levels', { photos, idea })
export const getLevel = (id: string): Promise<LevelSummary> => call(`/api/levels/${id}`)
export const sendLevelMove = (id: string, text: string): Promise<LevelSummary> => call(`/api/levels/${id}/turns`, { text })
export const getLevelClip = (id: string, turn: number): Promise<LevelClipView> => call(`/api/levels/${id}/clips/${turn}`)
