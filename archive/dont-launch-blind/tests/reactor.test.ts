import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { withCache } from '../src/simulators/cache.ts'
import { createReactorSimulator } from '../src/simulators/reactor.ts'
import { plan } from './fixtures.ts'

const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers })
const request = { plan, prompt: '{"video_style":"x"}', seconds: 10, seed: 5, image: null }
const queued = { id: 'g1', status: 'queued', files: null, error: null }
const finished = { ...queued, status: 'succeeded', files: [{ name: 'last_frame.png', url: 'https://files.test/last' }, { name: 'output.mp4', url: 'https://files.test/clip' }] }

function setup(...responses: Response[]) {
  const fetchMock = vi.fn<typeof fetch>()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  const sleep = vi.fn(async () => undefined)
  const simulator = createReactorSimulator({ apiKey: 'test-key', baseUrl: 'https://api.test', model: 'reactor/fast-pan2', promptMode: 'raw', fetch: fetchMock, sleep })
  const bodyOf = (call: number) => JSON.parse(String(fetchMock.mock.calls[call]?.[1]?.body))
  return { simulator, fetchMock, sleep, bodyOf }
}

describe('Reactor client', () => {
  it('submits, polls and downloads', async () => {
    const { simulator, fetchMock, bodyOf } = setup(json(queued, 202), json({ ...queued, status: 'running' }), json(finished), new Response(new Uint8Array([1, 2])))
    expect(await simulator.simulate(request)).toEqual(new Uint8Array([1, 2]))
    expect(bodyOf(0)).toEqual({ model: 'reactor/fast-pan2', input: { prompt: request.prompt, seconds: 10, seed: 5, prompt_mode: 'raw' } })
    expect(fetchMock.mock.calls[3]?.[0]).toBe('https://files.test/clip')
    expect(fetchMock.mock.calls[3]?.[1]?.headers).toBeUndefined()
  })
  it('uploads the image without leaking the key to the signed URL', async () => {
    const { simulator, fetchMock, bodyOf } = setup(json({ file_id: 'f1', presigned_url: 'https://files.test/put' }, 201), new Response(), json(finished, 202), json(finished), new Response(new Uint8Array([1])))
    await simulator.simulate({ ...request, image: { bytes: new Uint8Array([9, 9]), mime: 'image/png' } })
    expect(bodyOf(0)).toEqual({ name: 'start.png', size: 2, mime_type: 'image/png' })
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toEqual({ 'Content-Type': 'image/png' })
    expect(bodyOf(2).input.starting_frame).toBe('f1')
  })
  it('waits for Retry-After on 429', async () => {
    const { simulator, sleep } = setup(json({ error: 'no_capacity' }, 429, { 'Retry-After': '12' }), json(queued, 202), json(finished), new Response(new Uint8Array([1])))
    await simulator.simulate(request)
    expect(sleep).toHaveBeenCalledWith(12_000)
  })
  it('never resubmits after another error, because the clip may already be billed', async () => {
    const { simulator, fetchMock } = setup(json({ error: 'unavailable' }, 503))
    await expect(simulator.simulate(request)).rejects.toThrow(/503.*unavailable/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('keeps a billed clip through network errors, server errors and an expired link', async () => {
    const { simulator, fetchMock } = setup()
    fetchMock.mockResolvedValueOnce(json({ id: 'g1', status: 'accepted', error: 'none' }, 202))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(json({}, 502))
      .mockResolvedValueOnce(json({ id: 'g1', status: 'finalizing' }))
      .mockResolvedValueOnce(json({ unexpected: true }))
      .mockResolvedValueOnce(json(finished))
      .mockResolvedValueOnce(new Response('expired', { status: 403 }))
      .mockResolvedValueOnce(json(finished))
      .mockResolvedValueOnce(new Response(new Uint8Array([3])))
    expect(await simulator.simulate(request)).toEqual(new Uint8Array([3]))
  })
  it('reports a failed generation', async () => {
    const { simulator } = setup(json(queued, 202), json({ ...queued, status: 'failed', error: { code: 'moderated', message: 'blocked' } }))
    await expect(simulator.simulate(request)).rejects.toThrow(/g1 failed: .*moderated.*blocked/)
  })
})

describe('clip cache', () => {
  it('reuses identical requests only', async () => {
    const simulate = vi.fn(async () => new Uint8Array([4]))
    const cached = withCache({ name: 'm', simulate }, await mkdtemp(join(tmpdir(), 'dlb-test-')))
    await cached.simulate(request)
    expect(await cached.simulate(request)).toEqual(new Uint8Array([4]))
    expect(simulate).toHaveBeenCalledTimes(1)
    await cached.simulate({ ...request, seed: 6 })
    expect(simulate).toHaveBeenCalledTimes(2)
  })
})
