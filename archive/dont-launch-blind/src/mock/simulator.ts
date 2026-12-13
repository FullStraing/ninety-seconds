import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runTool } from '../media/ffmpeg.ts'
import type { Simulator } from '../simulators/types.ts'
import { mockOutcome } from './outcome.ts'
import type { MockOutcome } from './outcome.ts'

type Rgb = readonly [number, number, number]
interface Point { readonly x: number; readonly y: number }
interface Pose extends Point { readonly angle: number }

const WIDTH = 624
const HEIGHT = 352
const FPS = 12
const CREST = 430
const COLORS = { sky: [196, 170, 150], ground: [140, 84, 58], body: [232, 234, 238], dark: [38, 40, 46], flame: [255, 168, 60] } as const satisfies Record<string, Rgb>

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))
const roverGround = (x: number): number => (x < 150 ? 290 : x < CREST ? 290 - (x - 150) * 0.5 : 150)
const flatGround = (): number => 300

/** Paints a rotated rectangle given in the local coordinates of a pose. */
function paintBox(frame: Uint8Array, pose: Pose, box: { x: number; y: number; w: number; h: number }, color: Rgb): void {
  const reach = Math.hypot(Math.abs(box.x) + box.w, Math.abs(box.y) + box.h)
  const [cos, sin] = [Math.cos(pose.angle), Math.sin(pose.angle)]
  for (let y = Math.max(0, Math.floor(pose.y - reach)); y < Math.min(HEIGHT, pose.y + reach); y += 1) {
    for (let x = Math.max(0, Math.floor(pose.x - reach)); x < Math.min(WIDTH, pose.x + reach); x += 1) {
      const [dx, dy] = [x - pose.x, y - pose.y]
      const [u, v] = [dx * cos + dy * sin, -dx * sin + dy * cos]
      if (u >= box.x && u < box.x + box.w && v >= box.y && v < box.y + box.h) frame.set(color, (y * WIDTH + x) * 3)
    }
  }
}

function background(ground: (x: number) => number): Uint8Array {
  const frame = new Uint8Array(WIDTH * HEIGHT * 3)
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) frame.set(y >= ground(x) ? COLORS.ground : COLORS.sky, (y * WIDTH + x) * 3)
  }
  return frame
}

function roverPose(progress: number, outcome: MockOutcome): Pose {
  const tipped = outcome === 'tips' ? clamp((progress - 0.55) / 0.25, 0, 1) : 0
  const x = 80 + (outcome === 'tips' ? Math.min(progress, 0.6) * 430 - tipped * 50 : progress * 470)
  const slope = x < 150 || x > CREST ? 0 : -Math.atan(0.5)
  return { x, y: roverGround(x) - 4, angle: slope - tipped * 1.9 }
}

function paintRover(frame: Uint8Array, pose: Pose): void {
  paintBox(frame, pose, { x: -34, y: -30, w: 68, h: 16 }, COLORS.body)
  paintBox(frame, pose, { x: 14, y: -66, w: 5, h: 36 }, COLORS.dark)
  for (const x of [-34, -7, 20]) paintBox(frame, pose, { x, y: -14, w: 14, h: 14 }, COLORS.dark)
}

function paintRocket(frame: Uint8Array, progress: number): void {
  paintBox(frame, { x: 400, y: 300, angle: 0 }, { x: 0, y: -230, w: 16, h: 230 }, COLORS.dark)
  const flight = clamp((progress - 0.3) / 0.7, 0, 1)
  const pose = { x: 330 + flight * 62, y: 300 - flight * 120, angle: flight * 0.45 }
  if (progress > 0.1) paintBox(frame, pose, { x: -6, y: 0, w: 12, h: 26 }, COLORS.flame)
  paintBox(frame, pose, { x: -10, y: -110, w: 20, h: 110 }, COLORS.body)
}

/** Draws a simple cartoon so the whole app can be tested without keys or credits. */
export function createMockSimulator(): Simulator {
  return {
    name: 'mock',
    async simulate({ plan, seconds }) {
      const outcome = mockOutcome(plan)
      const base = background(outcome === 'drifts' ? flatGround : roverGround)
      const total = Math.round(seconds * FPS)
      const frames = Array.from({ length: total }, (_, index) => {
        const frame = Uint8Array.from(base)
        const progress = index / Math.max(1, total - 1)
        if (outcome === 'drifts') paintRocket(frame, progress)
        else paintRover(frame, roverPose(progress, outcome))
        return frame
      })
      const folder = await mkdtemp(join(tmpdir(), 'dlb-'))
      try {
        const path = join(folder, 'clip.mp4')
        const input = ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(FPS), '-i', 'pipe:0']
        await runTool('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...input, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path], Buffer.concat(frames))
        return new Uint8Array(await readFile(path))
      } finally {
        await rm(folder, { recursive: true, force: true })
      }
    },
  }
}
