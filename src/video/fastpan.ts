import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { joinClips, stillFrom } from './ffmpeg.ts'
import { buildExitPrompt, buildPrompt } from './promptBuilder.ts'
import type { ShotRequest } from './promptBuilder.ts'
import { stillFor, storedClip } from './scenes.ts'
import type { Room } from './scenes.ts'
import type { Simulator } from './types.ts'

/** What the player saw last: the room, and the last frame of every room visited so far. */
export interface View {
  readonly room: Room
  readonly frames: Partial<Record<Room, Uint8Array>>
}
export interface Shot extends Omit<ShotRequest, 'seconds'> {
  readonly path: string
  readonly seed: number
  readonly windowOpen: boolean
  readonly view: View
}
export interface ShotResult {
  /** live: FastPAN2 filmed this turn. fallback: the stored clip of the same kind. */
  readonly source: 'live' | 'fallback'
  readonly path: string
  readonly view: View
}
export type Film = (shot: Shot) => Promise<ShotResult>

export interface FilmOptions {
  readonly simulator: Simulator | null
  readonly framesDir: string
  readonly clipsDir: string
  readonly seconds: number
  readonly timeoutMs: number
}

const late = (ms: number): { readonly promise: Promise<never>; readonly cancel: () => void } => {
  const { promise, reject } = Promise.withResolvers<never>()
  const timer = setTimeout(() => reject(new Error(`no clip after ${ms / 1000}s`)), ms)
  return { promise, cancel: () => clearTimeout(timer) }
}

/** The next clip has to start from here, so a frame that cannot be read only costs the continuity. */
async function after(path: string, { room, view }: Shot): Promise<View> {
  const frame = await stillFrom(path, 'last').catch(() => null)
  const { [room]: _old, ...others } = view.frames
  return { room, frames: frame ? { ...others, [room]: new Uint8Array(frame) } : others }
}

export function createFilm({ simulator, framesDir, clipsDir, seconds, timeoutMs }: FilmOptions): Film {
  const openingFrame = async ({ view, room, windowOpen }: Shot, breaks: boolean): Promise<Uint8Array> =>
    view.frames[room] ?? new Uint8Array(await readFile(`${framesDir}/${stillFor(room, windowOpen && !breaks)}.jpg`))

  async function shoot(camera: Simulator, shot: Shot): Promise<readonly Uint8Array[]> {
    const { view, room, smokeLevel, seed } = shot
    const take = (prompt: string, bytes: Uint8Array) => camera.simulate({ prompt, seconds, seed, image: { bytes, mime: 'image/jpeg' } })
    const main = take(buildPrompt({ ...shot, seconds }), await openingFrame(shot, shot.clip === 'break_window'))
    const lastSeen = view.frames[view.room]
    if (view.room === room || !lastSeen) return [await main]
    // Both parts are filmed at once, so a change of room takes no longer than staying.
    return Promise.all([take(buildExitPrompt(view.room, room, smokeLevel, seconds), lastSeen), main])
  }

  async function save(parts: readonly Uint8Array[], path: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true })
    const [only] = parts
    if (parts.length === 1 && only) return writeFile(path, only)
    const files = parts.map((_, index) => `${path}.part${index}.mp4`)
    await Promise.all(parts.map((part, index) => writeFile(files[index] ?? '', part)))
    await joinClips(files, path)
    await Promise.all(files.map((file) => rm(file, { force: true })))
  }

  /** Asks FastPAN2 for the turn's clip. Any trouble ends in the stored clip, so the game never hangs. */
  return async (shot) => {
    const stored = `${clipsDir}/${storedClip(shot.clip, shot.room, shot.windowOpen)}.mp4`
    const fallback = async (): Promise<ShotResult> => ({ source: 'fallback', path: stored, view: await after(stored, shot) })
    if (!simulator) return fallback()
    const limit = late(timeoutMs)
    try {
      await save(await Promise.race([shoot(simulator, shot), limit.promise]), shot.path)
      return { source: 'live', path: shot.path, view: await after(shot.path, shot) }
    } catch (error) {
      console.warn(`Showing the stored clip ${shot.clip}: ${String(error)}`)
      return await fallback()
    } finally {
      limit.cancel()
    }
  }
}
