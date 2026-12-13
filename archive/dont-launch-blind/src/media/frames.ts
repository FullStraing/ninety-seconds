import { runTool } from './ffmpeg.ts'

export interface Frame {
  readonly time: number
  readonly jpeg: Uint8Array
}

const QUIET = ['-hide_banner', '-loglevel', 'error']

async function durationOf(path: string): Promise<number> {
  const output = await runTool('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path])
  const seconds = Number(output.toString().trim())
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('The simulated clip has no readable duration')
  return seconds
}

async function frameAt(path: string, time: number, width: number): Promise<Frame> {
  const jpeg = await runTool('ffmpeg', [...QUIET, '-ss', time.toFixed(3), '-i', path, '-frames:v', '1', '-vf', `scale=${width}:-2`, '-q:v', '3', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'])
  if (jpeg.byteLength === 0) throw new Error(`No frame at ${time.toFixed(1)}s`)
  return { time: Math.round(time * 10) / 10, jpeg }
}

/** Evenly spaced frames from the first to just before the last. */
export async function sampleFrames(path: string, count = 10, width = 768): Promise<readonly Frame[]> {
  const last = Math.max(0, (await durationOf(path)) - 0.15)
  return Promise.all(Array.from({ length: count }, (_, index) => frameAt(path, (last * index) / Math.max(1, count - 1), width)))
}

export async function firstFrame(path: string): Promise<Uint8Array> {
  return (await frameAt(path, 0, 1248)).jpeg
}
