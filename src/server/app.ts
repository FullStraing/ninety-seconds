import { relative } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { z } from 'zod'
import { stillFrom } from '../video/ffmpeg.ts'
import { LevelError } from '../level/service.ts'
import { GameError } from './game.ts'
import type { Games } from './game.ts'
import type { Levels } from '../level/service.ts'
import { addLevelRoutes } from './levels.ts'

const TurnSchema = z.object({ text: z.string().trim().min(1, 'Type what you do').max(200, 'Keep it under 200 characters') })
const TurnNumber = z.coerce.number().int().min(1).max(5)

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

  app.post('/api/games/:id/turns', bodyLimit({ maxSize: 4096 }), async (c) => {
    const input = TurnSchema.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ success: false, error: input.error.issues[0]?.message ?? 'Type what you do' }, 400)
    return c.json({ success: true, data: await games.play(c.req.param('id'), input.data.text) })
  })

  /** Answers once the clip is ready, or once the fallback takes over. */
  app.get('/api/games/:id/clips/:turn', async (c) => {
    const turn = TurnNumber.safeParse(c.req.param('turn'))
    if (!turn.success) return c.json({ success: false, error: 'No such turn.' }, 404)
    const { source } = await games.clip(c.req.param('id'), turn.data)
    return c.json({ success: true, data: { source, url: `${c.req.path}/video`, poster: `${c.req.path}/poster` } })
  })

  app.get('/api/games/:id/clips/:turn/video', async (c, next) => {
    const turn = TurnNumber.safeParse(c.req.param('turn'))
    if (!turn.success) return c.json({ success: false, error: 'No such turn.' }, 404)
    const { path } = await games.clip(c.req.param('id'), turn.data)
    return (await serveStatic({ path: relative(process.cwd(), path) })(c, next)) ?? c.notFound()
  })

  /** The first frame, so the player never sees a black box while the clip loads. */
  app.get('/api/games/:id/clips/:turn/poster', async (c) => {
    const turn = TurnNumber.safeParse(c.req.param('turn'))
    if (!turn.success) return c.json({ success: false, error: 'No such turn.' }, 404)
    const { path } = await games.clip(c.req.param('id'), turn.data)
    return c.body(new Uint8Array(await stillFrom(path, 'first')), 200, { 'Content-Type': 'image/jpeg' })
  })

  app.get('/api/games/:id/debrief', async (c) => c.json({ success: true, data: await games.debrief(c.req.param('id')) }))

  addLevelRoutes(app, levels)
  app.use('/*', serveStatic({ root: './dist' }))
  return app
}
