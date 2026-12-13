import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { SimulationRequest, Simulator } from './types.ts'

const keyOf = (name: string, settings: string, { prompt, seconds, seed, image }: SimulationRequest): string =>
  createHash('sha256')
    .update(JSON.stringify([name, settings, prompt, seconds, seed]))
    .update(image?.bytes ?? '')
    .digest('hex')

/** Identical requests reuse the saved clip, so repeating a run costs no credits. */
export function withCache(simulator: Simulator, directory: string, settings = ''): Simulator {
  return {
    name: simulator.name,
    async simulate(request) {
      const path = join(directory, `${keyOf(simulator.name, settings, request)}.mp4`)
      const saved = await readFile(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null
        throw error
      })
      if (saved) return new Uint8Array(saved)
      const video = await simulator.simulate(request)
      await mkdir(directory, { recursive: true })
      const temporary = `${path}.${process.pid}.tmp`
      await writeFile(temporary, video)
      await rename(temporary, path)
      return video
    },
  }
}
