import { relative } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { z } from 'zod'
import { stillFrom } from '../video/ffmpeg.ts'
import { LevelError } from '../level/service.ts'
import { GameError } from './game.ts'
import { ChoiceSchema, OptionsSchema } from './schemas.ts'
import type { Games } from './game.ts'
import type { Levels } from '../level/service.ts'
import type { ShotResult } from '../video/fastpan.ts'
import { addLevelRoutes } from './levels.ts'

const TurnNumber = z.coerce.number().int().min(1).max(5)
const FutureNumber = z.coerce.number().int().min(1).max(1000)

/** A clip, its video and its first frame. Answers once the clip is ready, or once the fallback takes over. */
function addClipRoutes(app: Hono, base: string, numbers: z.ZodType<number>, find: (id: string, number: number) => Promise<ShotResult>): void {
  const shot = (id: string, raw: string) => {
    const number = numbers.safeParse(raw)
    return number.success ? find(id, number.data) : null
  }
  const missing = { success: false, error: 'No such clip.' } as const
  app.get(base, async (c) => {
    const found = shot(c.req.param('id') ?? '', c.req.param('turn') ?? '')
    if (!found) return c.json(missing, 404)
    const { source } = await found
    return c.json({ success: true, data: { source, url: `${c.req.path}/video`, poster: `${c.req.path}/poster` } })
  })
  app.get(`${base}/video`, async (c, next) => {
    const found = shot(c.req.param('id') ?? '', c.req.param('turn') ?? '')
    if (!found) return c.json(missing, 404)
    const { path } = await found
    return (await serveStatic({ path: relative(process.cwd(), path) })(c, next)) ?? c.notFound()
  })
  /** The first frame, so the player never sees a black box while the clip loads. */
  app.get(`${base}/poster`, async (c) => {
    const found = shot(c.req.param('id') ?? '', c.req.param('turn') ?? '')
    if (!found) return c.json(missing, 404)
    const { path } = await found
    return c.body(new Uint8Array(await stillFrom(path, 'first')), 200, { 'Content-Type': 'image/jpeg' })
  })
}

export function createApp(games: Games, levels: Levels | null = null): Hono {
  const app = new Hono()
  app.use(secureHeaders())
  app.onError((error, c) => {
    if (error instanceof GameError || error instanceof LevelError) return c.json({ success: false, error: error.message }, error.status)
    console.error(error)
    return c.json({ success: false, error: 'Something went wrong on the server.' }, 500)
  })

  // JSON only: other sites cannot send it without a CORS preflight, which this server never grants.
  app.use('/api/*', async (c, next) => {
    if (c.req.method === 'POST' && c.req.path !== '/api/photos' && !c.req.header('Content-Type')?.startsWith('application/json')) return c.json({ success: false, error: 'Send JSON' }, 415)
    return next()
  })
  app.post('/api/games', (c) => c.json({ success: true, data: games.start() }, 201))

  /** SEE THE FUTURE: decides and films what would happen. The game does not change. */
  app.post('/api/games/:id/futures', bodyLimit({ maxSize: 4096 }), async (c) => {
    const input = OptionsSchema.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ success: false, error: input.error.issues[0]?.message ?? 'Type what you want to do' }, 400)
    return c.json({ success: true, data: await games.preview(c.req.param('id'), input.data) })
  })
  /** SHOW ME THREE FUTURES, once in a game. */
  app.post('/api/games/:id/three', (c) => c.json({ success: true, data: games.three(c.req.param('id')) }))
  /** DO IT on one of the futures, and CHANGE MY MIND on all of them. */
  app.post('/api/games/:id/commit', bodyLimit({ maxSize: 1024 }), async (c) => {
    const choice = ChoiceSchema.safeParse(await c.req.json().catch(() => ({})))
    if (!choice.success) return c.json({ success: false, error: 'Choose a future.' }, 400)
    return c.json({ success: true, data: games.commit(c.req.param('id'), choice.data.number) })
  })
  app.post('/api/games/:id/discard', (c) => c.json({ success: true, data: games.discard(c.req.param('id')) }))

  addClipRoutes(app, '/api/games/:id/clips/:turn', TurnNumber, (id, turn) => games.clip(id, turn))
  addClipRoutes(app, '/api/games/:id/futures/:turn', FutureNumber, (id, number) => games.futureClip(id, number))

  /** The last frame of a turn, for the report. */
  app.get('/api/games/:id/stills/:turn', async (c) => {
    const turn = TurnNumber.safeParse(c.req.param('turn'))
    if (!turn.success) return c.json({ success: false, error: 'No such turn.' }, 404)
    return c.body(new Uint8Array(await stillFrom(await games.still(c.req.param('id'), turn.data), 'last')), 200, { 'Content-Type': 'image/jpeg' })
  })
  app.post('/api/games/:id/finish', (c) => c.json({ success: true, data: games.finish(c.req.param('id')) }))

  addLevelRoutes(app, levels)
  app.use('/*', serveStatic({ root: './dist' }))
  return app
}
