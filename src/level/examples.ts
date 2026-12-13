import { readFile } from 'node:fs/promises'
import { runTool } from '../video/ffmpeg.ts'
import type { Story } from './types.ts'
import { kitchen } from './stories/kitchen.ts'
import { yessf } from './stories/yessf.ts'

export interface Example {
  readonly story: Story
  readonly photos: readonly Uint8Array[]
}
const STORIES: Readonly<Record<string, { readonly story: Story; readonly photos: number }>> = {
  yessf: { story: yessf, photos: 4 },
  kitchen: { story: kitchen, photos: 2 },
}

/** Levels whose story was written before the game. Their main films are stored too, see tapes.ts. */
export async function findExample(name: string): Promise<Example | null> {
  const found = Object.hasOwn(STORIES, name) ? STORIES[name] : undefined
  if (!found) return null
  const photos = await Promise.all(Array.from({ length: found.photos }, async (_, index) => new Uint8Array(await readFile(`public/places/${name}/${index + 1}.jpg`))))
  return { story: found.story, photos }
}

/** Photos are compared as tiny grey pictures, because the browser encodes every photo again. */
const SIDE = 16
/** Mean difference per pixel, out of 255. The same photo stays far below, another room far above. */
const SAME = 6
const sketch = (photo: Uint8Array): Promise<Uint8Array> =>
  runTool('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-frames:v', '1', '-vf', `scale=${SIDE}:${SIDE}:flags=area,format=gray`, '-f', 'rawvideo', 'pipe:1'], photo)
const distance = (a: Uint8Array, b: Uint8Array): number => a.reduce((sum, value, index) => sum + Math.abs(value - (b[index] ?? 0)), 0) / (SIDE * SIDE)

/** The prepared level made from exactly these photos, in any order, or null. */
export async function recognise(photos: readonly Uint8Array[]): Promise<Example | null> {
  const names = Object.entries(STORIES).filter(([, { photos: count }]) => count === photos.length).map(([name]) => name)
  if (names.length === 0) return null
  try {
    const given = await Promise.all(photos.map(sketch))
    for (const name of names) {
      const example = await findExample(name)
      const known = await Promise.all((example?.photos ?? []).map(sketch))
      if (known.every((one) => given.some((other) => distance(one, other) < SAME))) return example
    }
  } catch (error) {
    console.warn(`Photos not compared: ${String(error)}`)
  }
  return null
}
