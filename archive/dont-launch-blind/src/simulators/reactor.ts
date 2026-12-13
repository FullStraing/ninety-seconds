import { z } from 'zod'
import type { SimulationRequest, Simulator, StartImage } from './types.ts'

export interface ReactorOptions {
  readonly apiKey: string
  readonly baseUrl: string
  readonly model: string
  readonly promptMode: 'raw' | 'rewrite'
  readonly deadlineMs?: number
  readonly fetch?: typeof fetch
  readonly sleep?: (ms: number) => Promise<void>
}

/** Loose on purpose: a billed clip must not be lost because of a status or field we do not know. */
const CreatedSchema = z.object({ id: z.string() })
const GenerationSchema = z.object({
  id: z.string(),
  status: z.string(),
  files: z.array(z.object({ name: z.string(), url: z.string() })).nullish(),
  error: z.unknown().optional(),
})
const UploadSchema = z.object({ file_id: z.string(), presigned_url: z.string() })
type Generation = z.infer<typeof GenerationSchema>

const MAX_CREATE_ATTEMPTS = 6
const MAX_DOWNLOAD_ATTEMPTS = 3
const DEFAULT_DEADLINE_MS = 10 * 60_000
const EXTENSIONS: Record<StartImage['mime'], string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

const retryDelayMs = (response: Response, fallbackSeconds: number): number => {
  const seconds = Number(response.headers.get('Retry-After'))
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : fallbackSeconds) * 1000
}

async function failure(step: string, response: Response): Promise<Error> {
  const body = (await response.text()).slice(0, 400)
  return new Error(`Reactor ${step} failed (${response.status}): ${body}`)
}

/** Client for Reactor's Clip Generation API: https://docs.reactor.inc/generations/api-reference */
export function createReactorSimulator(options: ReactorOptions): Simulator {
  const request = options.fetch ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const auth = { Authorization: `Bearer ${options.apiKey}` }
  const jsonHeaders = { ...auth, 'Content-Type': 'application/json' }

  async function upload(image: StartImage): Promise<string> {
    const created = await request(`${options.baseUrl}/files`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ name: `start.${EXTENSIONS[image.mime]}`, size: image.bytes.byteLength, mime_type: image.mime }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!created.ok) throw await failure('file upload', created)
    const { file_id, presigned_url } = UploadSchema.parse(await created.json())
    const put = await request(presigned_url, {
      method: 'PUT',
      headers: { 'Content-Type': image.mime },
      body: Buffer.from(image.bytes),
      signal: AbortSignal.timeout(60_000),
    })
    if (!put.ok) throw await failure('image transfer', put)
    return file_id
  }

  /** Only 429 is retried: after any other failure the generation may already be running and billed. */
  async function create(input: Record<string, unknown>): Promise<string> {
    for (let attempt = 1; ; attempt += 1) {
      const response = await request(`${options.baseUrl}/generations`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ model: options.model, input }),
        signal: AbortSignal.timeout(60_000),
      })
      if (response.ok) return CreatedSchema.parse(await response.json()).id
      if (response.status !== 429 || attempt >= MAX_CREATE_ATTEMPTS) throw await failure('generation request', response)
      await sleep(retryDelayMs(response, 10))
    }
  }

  async function waitForResult(id: string): Promise<Generation> {
    const deadline = Date.now() + (options.deadlineMs ?? DEFAULT_DEADLINE_MS)
    while (Date.now() < deadline) {
      const response = await request(`${options.baseUrl}/generations/${encodeURIComponent(id)}`, { headers: auth, signal: AbortSignal.timeout(30_000) }).catch(() => null)
      if (response?.ok) {
        const generation = GenerationSchema.safeParse(await response.json().catch(() => null)).data
        if (generation?.status === 'succeeded') return generation
        if (generation?.status === 'failed') {
          throw new Error(`Reactor generation ${id} failed: ${JSON.stringify(generation.error)}`)
        }
      } else if (response && response.status !== 429 && response.status < 500) {
        throw await failure(`status check for ${id}`, response)
      }
      await sleep(response ? retryDelayMs(response, 5) : 5000)
    }
    throw new Error(`Reactor generation ${id} did not finish in time`)
  }

  async function download(generation: Generation): Promise<Uint8Array> {
    const video = generation.files?.find(({ name }) => name === 'output.mp4')
    if (!video) throw new Error('no video in the result')
    const response = await request(video.url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok) throw new Error(`download status ${response.status}`)
    return new Uint8Array(await response.arrayBuffer())
  }

  /** Signed links expire, so each new try asks for a fresh one. */
  async function collect(id: string): Promise<Uint8Array> {
    for (let attempt = 1; ; attempt += 1) {
      const generation = await waitForResult(id)
      try {
        return await download(generation)
      } catch (error) {
        if (attempt >= MAX_DOWNLOAD_ATTEMPTS) throw new Error(`Could not download Reactor generation ${id}: ${String(error)}`)
        await sleep(2000)
      }
    }
  }

  return {
    name: options.model,
    async simulate({ prompt, seconds, seed, image }: SimulationRequest) {
      const fileId = image ? await upload(image) : null
      const id = await create({
        prompt,
        seconds,
        seed,
        prompt_mode: options.promptMode,
        ...(fileId ? { starting_frame: fileId } : {}),
      })
      return collect(id)
    },
  }
}
