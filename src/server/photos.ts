import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const TIMEOUT_MS = 20_000

export const isJpeg = (bytes: Uint8Array): boolean => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
const isHeic = (bytes: Uint8Array): boolean => /^ftyp(heic|heix|hevc|mif1|msf1)/.test(Buffer.from(bytes.subarray(4, 12)).toString('latin1'))

/** iPhone photos are HEIC, which Chrome cannot open. macOS can: sips turns them into JPEG. */
export async function heicToJpeg(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (!isHeic(bytes)) return null
  const folder = await mkdtemp(join(tmpdir(), 'ninety-photo-'))
  try {
    await writeFile(join(folder, 'in.heic'), bytes)
    await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-Z', '2000', join(folder, 'in.heic'), '--out', join(folder, 'out.jpg')], { timeout: TIMEOUT_MS })
    return new Uint8Array(await readFile(join(folder, 'out.jpg')))
  } catch (error) {
    console.warn(`Photo not converted: ${String(error)}`)
    return null
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}
