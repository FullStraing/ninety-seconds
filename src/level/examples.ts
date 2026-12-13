import { readFile } from 'node:fs/promises'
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

/** Levels whose story was written before the game. Their clips are not: FastPAN2 films them while you play. */
export async function findExample(name: string): Promise<Example | null> {
  const found = Object.hasOwn(STORIES, name) ? STORIES[name] : undefined
  if (!found) return null
  const photos = await Promise.all(Array.from({ length: found.photos }, async (_, index) => new Uint8Array(await readFile(`public/places/${name}/${index + 1}.jpg`))))
  return { story: found.story, photos }
}
