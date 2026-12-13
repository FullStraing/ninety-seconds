import { relative } from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import type { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { LevelError } from '../level/service.ts'
import type { Levels } from '../level/service.ts'
import type { LevelClip } from '../level/film.ts'
import { findExample, recognise } from '../level/examples.ts'
import { MAX_PHOTOS, MAX_TURNS } from '../level/types.ts'
import { stillFrom } from '../video/ffmpeg.ts'
import { ChoiceSchema, OptionsSchema } from './schemas.ts'
import { heicToJpeg, isJpeg } from './photos.ts'

const MAX_PHOTO_BYTES = 25 * 1024 * 1024
const MAX_LEVEL_BYTES = 12 * 1024 * 1024
const NewSchema = z.object({
  photos: z.array(z.base64()).min(1, 'Add at least one photo').max(MAX_PHOTOS, `Add up to ${MAX_PHOTOS} photos`),
  idea: z.string().trim().max(200).default(''),
})
const ClipNumber = z.coerce.number().int().min(0).max(MAX_TURNS)
const FutureNumber = z.coerce.number().int().min(1).max(1000)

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
    const game = on()
    // An idea of the player's own needs a new story, even in a place the game knows.
    const known = input.data.idea ? null : await recognise(photos)
    return c.json({ success: true, data: known ? game.start(known.story, known.photos) : game.create(photos, input.data.idea) }, 202)
  })
  /** A level written before the game, from photos in this repository. It is filmed live like any other. */
  app.post('/api/examples/:name', async (c) => {
    const example = await findExample(c.req.param('name'))
    return example ? c.json({ success: true, data: on().start(example.story, example.photos) }, 201) : c.json({ success: false, error: 'No such level.' }, 404)
  })
  app.get('/api/levels/:id/photos/:place', (c) => c.body(new Uint8Array(on().photo(c.req.param('id'), c.req.param('place'))), 200, { 'Content-Type': 'image/jpeg' }))
  app.get('/api/levels/:id/now', async (c) => c.body(new Uint8Array(await on().now(c.req.param('id'))), 200, { 'Content-Type': 'image/jpeg' }))
  app.post('/api/levels/:id/three', (c) => c.json({ success: true, data: on().foresee(c.req.param('id')) }))
  app.get('/api/levels/:id', (c) => c.json({ success: true, data: on().summary(c.req.param('id')) }))
  /** SEE THE FUTURE, then DO IT or CHANGE MY MIND. */
  app.post('/api/levels/:id/futures', bodyLimit({ maxSize: 4096 }), async (c) => {
    const input = OptionsSchema.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ success: false, error: input.error.issues[0]?.message ?? 'Type what you want to do' }, 400)
    return c.json({ success: true, data: await on().preview(c.req.param('id'), input.data) })
  })
  app.post('/api/levels/:id/commit', bodyLimit({ maxSize: 1024 }), async (c) => {
    const choice = ChoiceSchema.safeParse(await c.req.json().catch(() => ({})))
    if (!choice.success) return c.json({ success: false, error: 'Choose a future.' }, 400)
    return c.json({ success: true, data: on().commit(c.req.param('id'), choice.data.number) })
  })
  app.post('/api/levels/:id/finish', (c) => c.json({ success: true, data: on().finish(c.req.param('id')) }))
  app.get('/api/levels/:id/stills/:turn', async (c) => {
    const turn = ClipNumber.safeParse(c.req.param('turn'))
    if (!turn.success) throw new LevelError('No such turn.', 404)
    return c.body(new Uint8Array(await on().still(c.req.param('id'), turn.data)), 200, { 'Content-Type': 'image/jpeg' })
  })
  app.post('/api/levels/:id/discard', (c) => c.json({ success: true, data: on().discard(c.req.param('id')) }))

  addLevelClips(app, '/api/levels/:id/clips/:number', ClipNumber, (id, number) => on().clip(id, number))
  addLevelClips(app, '/api/levels/:id/futures/:number', FutureNumber, (id, number) => on().futureClip(id, number))
}

/** A clip, its video and its first frame. A clip that could not be filmed has no url. */
function addLevelClips(app: Hono, base: string, numbers: z.ZodType<number>, find: (id: string, number: number) => Promise<LevelClip>): void {
  const pathOf = async (id: string | undefined, number: string | undefined): Promise<string | null> => {
    const index = numbers.safeParse(number)
    if (!index.success || !id) throw new LevelError('No such clip.', 404)
    return (await find(id, index.data)).path
  }
  app.get(base, async (c) => {
    const path = await pathOf(c.req.param('id'), c.req.param('number'))
    return c.json({ success: true, data: path ? { url: `${c.req.path}/video`, poster: `${c.req.path}/poster` } : { url: null, poster: null } })
  })
  app.get(`${base}/video`, async (c, next) => {
    const path = await pathOf(c.req.param('id'), c.req.param('number'))
    return (path && (await serveStatic({ path: relative(process.cwd(), path) })(c, next))) || c.notFound()
  })
  app.get(`${base}/poster`, async (c) => {
    const path = await pathOf(c.req.param('id'), c.req.param('number'))
    return path ? c.body(new Uint8Array(await stillFrom(path, 'first')), 200, { 'Content-Type': 'image/jpeg' }) : c.notFound()
  })
}
