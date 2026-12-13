import type { Debrief, Ending, TurnRecord, World } from '../engine/types.ts'

export interface GameView {
  readonly id: string
  readonly world: World
  readonly history: readonly TurnRecord[]
  readonly ending: Ending | null
}
export interface ClipView {
  readonly source: 'live' | 'fallback'
  readonly url: string
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('The game server does not answer. Is it running?') })
  const answer = (await response.json().catch(() => null)) as { data?: T; error?: string } | null
  if (!response.ok || answer?.data === undefined) throw new Error(answer?.error ?? 'Something went wrong. Try again.')
  return answer.data
}

export const startGame = (): Promise<GameView> => call('/api/games', {})
export const sendMove = (id: string, text: string): Promise<GameView> => call(`/api/games/${id}/turns`, { text })
export const getClip = (id: string, turn: number): Promise<ClipView> => call(`/api/games/${id}/clips/${turn}`)
export const getDebrief = (id: string): Promise<Debrief> => call(`/api/games/${id}/debrief`)
