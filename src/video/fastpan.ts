import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { buildPrompt } from './promptBuilder.ts'
import type { ShotRequest } from './promptBuilder.ts'
import type { Simulator } from './types.ts'

export interface Shot extends Omit<ShotRequest, 'seconds' | 'facts'> {
  readonly path: string
  readonly seed: number
}
/** live: FastPAN2 filmed this turn. fallback: show the stored clip of the same kind. */
export type ShotResult = 'live' | 'fallback'
export type Film = (shot: Shot) => Promise<ShotResult>

export interface FilmOptions {
  readonly simulator: Simulator | null
  readonly framesDir: string
  readonly seconds: number
  readonly timeoutMs: number
}

const late = (ms: number): { readonly promise: Promise<never>; readonly cancel: () => void } => {
  const { promise, reject } = Promise.withResolvers<never>()
  const timer = setTimeout(() => reject(new Error(`no clip after ${ms / 1000}s`)), ms)
  return { promise, cancel: () => clearTimeout(timer) }
}

/** Asks FastPAN2 for the turn's clip. Any trouble ends in the fallback, so the game never hangs. */
export function createFilm({ simulator, framesDir, seconds, timeoutMs }: FilmOptions): Film {
  return async ({ path, seed, ...shot }) => {
    if (!simulator) return 'fallback'
    const limit = late(timeoutMs)
    try {
      const bytes = new Uint8Array(await readFile(`${framesDir}/${shot.scene}.jpg`))
      const clip = await Promise.race([
        simulator.simulate({ prompt: buildPrompt({ ...shot, seconds }), seconds, seed, image: { bytes, mime: 'image/jpeg' } }),
        limit.promise,
      ])
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, clip)
      return 'live'
    } catch (error) {
      console.warn(`Showing the fallback clip ${shot.clip}: ${String(error)}`)
      return 'fallback'
    } finally {
      limit.cancel()
    }
  }
}
