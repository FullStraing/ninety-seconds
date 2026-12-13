import { relative } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import type { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { LevelError } from '../level/service.ts'
import type { Levels } from '../level/service.ts'
import { MAX_PHOTOS, MAX_TURNS } from '../level/types.ts'
import { stillFrom } from '../video/ffmpeg.ts'
import { heicToJpeg, isJpeg } from './photos.ts'

const MAX_PHOTO_BYTES = 25 * 1024 * 1024
const MAX_LEVEL_BYTES = 12 * 1024 * 1024
const NewSchema = z.object({
  photos: z.array(z.base64()).min(1, 'Add at least one photo').max(MAX_PHOTOS, `Add up to ${MAX_PHOTOS} photos`),
  idea: z.string().trim().max(200).default(''),
})
const TurnSchema = z.object({ text: z.string().trim().min(1, 'Type what you do').max(200, 'Keep it under 200 characters') })
const ClipNumber = z.coerce.number().int().min(0).max(MAX_TURNS)

/** Levels made from the player's photos. Photos are kept in memory only, and go to Claude and FastPAN2. */
export function addLevelRoutes(app: Hono, levels: Levels | null): void {
  const on = (): Levels => {
    if (!levels) throw new LevelError('Levels from photos need Claude and a Reactor key. See .env.example.', 409)
    return levels
  }
  app.post('/api/photos', bodyLimit({ maxSize: MAX_PHOTO_BYTES }), async (c) => {
    if (c.req.header('Content-Type') !== 'application/octet-stream') return c.json({ success: false, error: 'Send a file' }, 415)
    const jpeg = await heicToJpeg(new Uint8Array(await c.req.arrayBuffer()))
    return jpeg ? c.body(new Uint8Array(jpeg), 200, { 'Content-Type': 'image/jpeg' }) : c.json({ success: false, error: 'This file is not a photo the game can open. Use JPEG, PNG or HEIC.' }, 422)
  })
  app.post('/api/levels', bodyLimit({ maxSize: MAX_LEVEL_BYTES }), async (c) => {
    const input = NewSchema.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ success: false, error: input.error.issues[0]?.message ?? 'Add photos' }, 400)
    const photos = input.data.photos.map((photo) => new Uint8Array(Buffer.from(photo, 'base64')))
    if (!photos.every(isJpeg)) return c.json({ success: false, error: 'Photos must be JPEG.' }, 400)
    return c.json({ success: true, data: on().create(photos, input.data.idea) }, 202)
  })
  app.get('/api/levels/:id', (c) => c.json({ success: true, data: on().summary(c.req.param('id')) }))
  app.post('/api/levels/:id/turns', bodyLimit({ maxSize: 4096 }), async (c) => {
    const input = TurnSchema.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ success: false, error: input.error.issues[0]?.message ?? 'Type what you do' }, 400)
    return c.json({ success: true, data: await on().turn(c.req.param('id'), input.data.text) })
  })

  const pathOf = async (id: string, number: string): Promise<string | null> => {
    const index = ClipNumber.safeParse(number)
    if (!index.success) throw new LevelError('No such clip.', 404)
    return (await on().clip(id, index.data)).path
  }
  app.get('/api/levels/:id/clips/:turn', async (c) => {
    const path = await pathOf(c.req.param('id'), c.req.param('turn'))
    return c.json({ success: true, data: path ? { url: `${c.req.path}/video`, poster: `${c.req.path}/poster` } : { url: null, poster: null } })
  })
  app.get('/api/levels/:id/clips/:turn/video', async (c, next) => {
    const path = await pathOf(c.req.param('id'), c.req.param('turn'))
    return (path && (await serveStatic({ path: relative(process.cwd(), path) })(c, next))) || c.notFound()
  })
  app.get('/api/levels/:id/clips/:turn/poster', async (c) => {
    const path = await pathOf(c.req.param('id'), c.req.param('turn'))
    return path ? c.body(new Uint8Array(await stillFrom(path, 'first')), 200, { 'Content-Type': 'image/jpeg' }) : c.notFound()
  })
}
