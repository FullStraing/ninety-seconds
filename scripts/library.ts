import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { loadConfig } from '../src/config.ts'
import { CLIP_KEYS } from '../src/engine/types.ts'
import type { ClipKey } from '../src/engine/types.ts'
import { stillFrom } from '../src/video/ffmpeg.ts'
import { buildPrompt, buildStillPrompt } from '../src/video/promptBuilder.ts'
import { createReactorSimulator } from '../src/video/reactor.ts'
import { BEATS, ROOMS, STILLS, VARIANTS } from '../src/video/scenes.ts'
import type { Room, Still, StoredClip } from '../src/video/scenes.ts'

// Makes the stills that keep every room looking the same, and the fallback clips.
// Existing files are kept, so delete one (or name it) to make it again. Each clip costs credits.
const USAGE = 'Usage: pnpm library stills|clips [name ...] [--seed 7]'
const BURST = 3
const { values, positionals } = parseArgs({ allowPositionals: true, options: { seed: { type: 'string', default: '7' } } })
const [mode, ...names] = positionals
const seed = Number(values.seed)
if ((mode !== 'stills' && mode !== 'clips') || !Number.isInteger(seed)) throw new Error(USAGE)

const config = loadConfig(process.env)
if (!config.REACTOR_API_KEY) throw new Error('Add REACTOR_API_KEY to .env')
const camera = createReactorSimulator({ apiKey: config.REACTOR_API_KEY, baseUrl: config.REACTOR_BASE_URL, model: config.REACTOR_MODEL })
const seconds = config.CLIP_SECONDS
const still = (scene: Still): string => `public/frames/${scene}.jpg`
const missing = (path: string): Promise<boolean> => access(path).then(() => false, () => true)

/** The broken window continues from the clip that breaks it, so both show the same room. */
async function makeStill(scene: Still): Promise<void> {
  if (scene === 'bedroom_open') {
    await writeFile(still(scene), await stillFrom('public/clips/break_window.mp4', 'last'))
    return
  }
  const draft = `data/stills/${scene}-${seed}.mp4`
  await writeFile(draft, await camera.simulate({ prompt: buildStillPrompt(scene, seconds), seconds, seed, image: null }))
  await writeFile(still(scene), await stillFrom(draft, 'first'))
}

/** "wait-bedroom_open" is the move "wait", filmed from the still "bedroom_open". */
function setting(name: StoredClip): { readonly clip: ClipKey; readonly room: Room; readonly from: Still } {
  const [move, place] = name.split('-')
  const clip = CLIP_KEYS.find((key) => key === move)
  if (!clip) throw new Error(`Unknown clip ${name}`)
  const from = STILLS.find((key) => key === place) ?? BEATS[clip].room ?? 'bedroom'
  return { clip, from, room: ROOMS.find((key) => key === from) ?? 'bedroom' }
}

async function makeClip(name: StoredClip): Promise<void> {
  const { clip, room, from } = setting(name)
  const image = { bytes: new Uint8Array(await readFile(still(from))), mime: 'image/jpeg' as const }
  const path = `public/clips/${name}.mp4`
  await writeFile(path, await camera.simulate({ prompt: buildPrompt({ clip, room, smokeLevel: 1, seconds }), seconds, seed, image }))
  await writeFile(`public/posters/${name}.jpg`, await stillFrom(path, 'first'))
}

async function pick<Name extends string>(all: readonly Name[], path: (name: Name) => string): Promise<readonly Name[]> {
  if (names.length > 0) return all.filter((name) => names.includes(name))
  const checks = await Promise.all(all.map(async (name) => ({ name, needed: await missing(path(name)) })))
  return checks.filter(({ needed }) => needed).map(({ name }) => name)
}

async function makeAll<Name extends string>(chosen: readonly Name[], make: (name: Name) => Promise<void>): Promise<void> {
  for (let start = 0; start < chosen.length; start += BURST) {
    await Promise.all(chosen.slice(start, start + BURST).map(async (name) => {
      const started = Date.now()
      try {
        await make(name)
        console.info(`${name}: ${Math.round((Date.now() - started) / 1000)}s`)
      } catch (error) {
        console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`)
        process.exitCode = 1
      }
    }))
  }
}

await Promise.all(['public/clips', 'public/posters', 'public/frames', 'data/stills'].map((path) => mkdir(path, { recursive: true })))
if (mode === 'stills') await makeAll(await pick(STILLS, still), makeStill)
else await makeAll(await pick<StoredClip>([...CLIP_KEYS, ...VARIANTS], (name) => `public/clips/${name}.mp4`), makeClip)
