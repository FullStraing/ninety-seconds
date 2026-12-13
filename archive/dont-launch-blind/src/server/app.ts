import { randomUUID } from 'node:crypto'
import { access } from 'node:fs/promises'
import { relative } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import type { Agents } from '../agents/types.ts'
import { SCENARIOS } from '../domain/scenarios.ts'
import { createRun, runLoop } from '../loop.ts'
import type { LoopSettings } from '../loop.ts'
import { firstFrame, sampleFrames } from '../media/frames.ts'
import type { Simulator } from '../simulators/types.ts'
import type { RunStore } from '../store.ts'
import { parseRunInput } from './input.ts'

export interface AppDeps {
  readonly agents: Agents
  readonly simulator: Simulator
  readonly store: RunStore
  readonly settings: LoopSettings
}

const BUSY = 'A run is already in progress. Wait for it to finish.'
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : 'Unexpected error')

export function createApp({ agents, simulator, store, settings }: AppDeps): Hono {
  const app = new Hono()
  let active = false

  app.use(secureHeaders())
  app.onError((error, c) => {
    console.error(error)
    return c.json({ success: false, error: 'Something went wrong on the server. See its terminal output.' }, 500)
  })

  app.get('/api/config', (c) =>
    c.json({ success: true, data: { simulator: simulator.name, agents: agents.name, scenarios: SCENARIOS, settings } }))

  app.get('/api/runs', async (c) => c.json({ success: true, data: await store.list() }))

  app.get('/api/runs/:id', async (c) => {
    const run = await store.get(c.req.param('id'))
    return run ? c.json({ success: true, data: run }) : c.json({ success: false, error: 'Run not found' }, 404)
  })

  // JSON only: other sites cannot send it without a CORS preflight, which this server never grants.
  app.post('/api/runs', bodyLimit({ maxSize: 15 * 1024 * 1024 }), async (c) => {
    if (!c.req.header('Content-Type')?.startsWith('application/json')) return c.json({ success: false, error: 'Send JSON' }, 415)
    if (active) return c.json({ success: false, error: BUSY }, 409)
    let input
    try {
      input = parseRunInput(await c.req.json())
    } catch (error) {
      return c.json({ success: false, error: messageOf(error) }, 400)
    }
    // Another request may have started a run while this body was being read.
    if (active) return c.json({ success: false, error: BUSY }, 409)
    active = true
    const run = createRun(randomUUID(), input.mission, { simulator: simulator.name, agents: agents.name })
    const media = { saveClip: store.saveClip, sampleFrames: (path: string) => sampleFrames(path), firstFrame }
    runLoop(run, input.image, { agents, simulator, media, onUpdate: store.save }, settings)
      .catch((error: unknown) => console.error('Run could not be saved:', error))
      .finally(() => { active = false })
    return c.json({ success: true, data: { id: run.id } }, 202)
  })

  app.get('/api/runs/:id/clips/:name', async (c, next) => {
    const path = store.clipPath(c.req.param('id'), c.req.param('name'))
    const exists = path !== null && (await access(path).then(() => true, () => false))
    if (!path || !exists) return c.json({ success: false, error: 'Clip not found' }, 404)
    return (await serveStatic({ path: relative(process.cwd(), path) })(c, next)) ?? c.notFound()
  })

  app.use('/*', serveStatic({ root: './public' }))
  return app
}
