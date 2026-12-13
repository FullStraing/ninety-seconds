import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { loadConfig } from '../src/config.ts'
import { buildCaption, buildTextPrompt } from '../src/domain/caption.ts'
import { SAMPLE_PLANS } from '../src/domain/sample-plans.ts'
import { firstFrame } from '../src/media/frames.ts'
import { detectImage } from '../src/server/input.ts'
import type { StartImage } from '../src/simulators/types.ts'
import { createSimulator } from '../src/wiring.ts'

// Makes real clips of a fixed plan. The risky plan names no outcome, so it shows
// whether FastPAN2 can predict a failure by itself. Each clip costs credits.
const USAGE = 'Usage: pnpm smoke [seed or range, like 1000-1005] [--scene rover|rocket] [--plan risky|gentle|named] [--image photo.jpg]'
const BURST = 3
const MAX_CLIPS = 12

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { scene: { type: 'string', default: 'rover' }, plan: { type: 'string', default: 'risky' }, image: { type: 'string' } },
})
const { scene, plan: variant } = values
const range = /^(\d+)(?:-(\d+))?$/.exec(positionals[0] ?? '1000')
const first = Number(range?.[1])
const count = Number(range?.[2] ?? first) - first + 1
if (!range || count < 1 || count > MAX_CLIPS || (scene !== 'rover' && scene !== 'rocket') || (variant !== 'risky' && variant !== 'gentle' && variant !== 'named')) {
  throw new Error(USAGE)
}

async function loadImage(path: string): Promise<StartImage> {
  const bytes = new Uint8Array(await readFile(path))
  const mime = detectImage(bytes)
  if (!mime) throw new Error('The starting image must be a PNG, JPEG or WebP file')
  return { bytes, mime }
}

const config = loadConfig({ ...process.env, SIMULATOR: 'reactor', AGENTS: 'mock' })
const simulator = createSimulator(config)
const image = values.image ? await loadImage(values.image) : null
const plan = SAMPLE_PLANS[scene][variant]
const seconds = config.CLIP_SECONDS
const prompt = config.PROMPT_MODE === 'raw' ? buildCaption(plan, seconds) : buildTextPrompt(plan, seconds)
const folder = join(config.DATA_DIR, 'smoke')
await mkdir(folder, { recursive: true })

async function makeClip(seed: number): Promise<void> {
  const started = Date.now()
  const name = join(folder, `${scene}-${variant}-${config.PROMPT_MODE}${image ? '-image' : ''}-${seed}`)
  try {
    await writeFile(`${name}.mp4`, await simulator.simulate({ plan, prompt, seconds, seed, image }))
    await writeFile(`${name}.jpg`, await firstFrame(`${name}.mp4`))
    console.info(`Saved ${name}.mp4 and its first frame after ${Math.round((Date.now() - started) / 1000)}s`)
  } catch (error) {
    console.error(`Seed ${seed}: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}

const seeds = Array.from({ length: count }, (_, offset) => first + offset)
console.info(`Making ${count} clip(s) of ${seconds}s with ${config.REACTOR_MODEL}: ${scene}, ${variant} plan`)
for (let start = 0; start < seeds.length; start += BURST) await Promise.all(seeds.slice(start, start + BURST).map(makeClip))
