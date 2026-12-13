import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

/** Runs ffmpeg without a shell and returns its stdout. */
export function runTool(command: 'ffmpeg', args: readonly string[], input?: Uint8Array): Promise<Buffer> {
  return new Promise((done, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk))
    child.on('error', (error) => reject(new Error(`Could not start ${command}. Is it installed? ${error.message}`)))
    child.on('close', (code) => {
      if (code === 0) done(Buffer.concat(out))
      else reject(new Error(`${command} failed: ${Buffer.concat(err).toString().trim().slice(-400)}`))
    })
    child.stdin.on('error', () => undefined) // an early exit is reported by 'close'
    child.stdin.end(input)
  })
}

/** Plays clips from the same camera model one after another, without encoding them again. */
export async function joinClips(files: readonly string[], target: string): Promise<void> {
  const list = files.map((file) => `file 'file:${resolve(file).replaceAll("'", "'\\''")}'`).join('\n')
  await runTool('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-protocol_whitelist', 'file,pipe', '-i', 'pipe:0', '-c', 'copy', target], Buffer.from(list))
}

/** JPEG still from a clip: the opening frame, or one just before the end. */
export function stillFrom(path: string, at: 'first' | 'last'): Promise<Buffer> {
  const seek = at === 'first' ? [] : ['-sseof', '-0.15']
  return runTool('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...seek, '-i', path, '-frames:v', '1', '-q:v', '2', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'])
}

/** Writes one clip, or several joined into one. */
export async function saveClip(parts: readonly Uint8Array[], path: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const [only] = parts
  if (parts.length === 1 && only) return writeFile(path, only)
  const files = parts.map((part, index) => ({ part, file: `${path}.part${index}.mp4` }))
  await Promise.all(files.map(({ part, file }) => writeFile(file, part)))
  await joinClips(files.map(({ file }) => file), path)
  await Promise.all(files.map(({ file }) => rm(file, { force: true })))
}
