import { z } from 'zod'
import { findScenario } from '../domain/scenarios.ts'
import type { Mission } from '../domain/schemas.ts'
import type { StartImage } from '../simulators/types.ts'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

const RunInputSchema = z.object({
  scenarioId: z.string().max(40).nullish(),
  goal: z.string().trim().min(5).max(400),
  scene: z.string().trim().max(800).default(''),
  proposedPlan: z.string().trim().max(800).default(''),
  imageBase64: z.string().max(Math.ceil(MAX_IMAGE_BYTES * 1.4)).nullish(),
})

export interface RunInput {
  readonly mission: Mission
  readonly image: StartImage | null
}

/** The type comes from the bytes, not from what the browser claims. */
export function detectImage(bytes: Uint8Array): StartImage['mime'] | null {
  const head = Buffer.from(bytes.subarray(0, 12))
  if (head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png'
  if (head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg'
  if (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

function decodeImage(base64: string): StartImage {
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'))
  const mime = detectImage(bytes)
  if (!mime) throw new Error('The starting image must be a PNG, JPEG or WebP file')
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('The starting image is larger than 10 MB')
  return { bytes, mime }
}

export function parseRunInput(body: unknown): RunInput {
  const parsed = RunInputSchema.safeParse(body)
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error))
  const { scenarioId, goal, scene, proposedPlan, imageBase64 } = parsed.data
  if (!scene && !imageBase64) throw new Error('Describe the scene or add a starting image')
  const scenario = scenarioId ? findScenario(scenarioId) : undefined
  return {
    mission: { scenarioId: scenario?.scenarioId ?? null, title: scenario?.title ?? 'Custom mission', goal, scene, proposedPlan },
    image: imageBase64 ? decodeImage(imageBase64) : null,
  }
}
