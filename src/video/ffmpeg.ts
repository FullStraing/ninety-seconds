import { spawn } from 'node:child_process'

/** Runs ffmpeg without a shell and returns its stdout. */
export function runTool(command: 'ffmpeg', args: readonly string[], input?: Uint8Array): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk))
    child.on('error', (error) => reject(new Error(`Could not start ${command}. Is it installed? ${error.message}`)))
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out))
      else reject(new Error(`${command} failed: ${Buffer.concat(err).toString().trim().slice(-400)}`))
    })
    child.stdin.on('error', () => undefined) // an early exit is reported by 'close'
    child.stdin.end(input)
  })
}

/** JPEG still from a clip: the opening frame, or one just before the end. */
export function stillFrom(path: string, at: 'first' | 'last'): Promise<Buffer> {
  const seek = at === 'first' ? [] : ['-sseof', '-0.15']
  return runTool('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...seek, '-i', path, '-frames:v', '1', '-q:v', '2', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'])
}
