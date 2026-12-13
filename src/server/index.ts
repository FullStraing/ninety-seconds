import { join } from 'node:path'
import { serve } from '@hono/node-server'
import Anthropic from '@anthropic-ai/sdk'
import { loadConfig } from '../config.ts'
import type { Config } from '../config.ts'
import { createApiAsk } from '../llm/api.ts'
import { createSubscriptionAsk } from '../llm/subscription.ts'
import type { Ask } from '../llm/types.ts'
import { createLevels } from '../level/service.ts'
import { createFilm } from '../video/fastpan.ts'
import type { View } from '../video/fastpan.ts'
import { stillFrom } from '../video/ffmpeg.ts'
import { createReactorSimulator } from '../video/reactor.ts'
import { createApp } from './app.ts'
import { createGames } from './game.ts'

function askFor({ LLM, ANTHROPIC_API_KEY }: Config): Ask | null {
  if (LLM === 'subscription') return createSubscriptionAsk()
  return LLM === 'api' && ANTHROPIC_API_KEY ? createApiAsk(new Anthropic({ apiKey: ANTHROPIC_API_KEY, timeout: 60_000 })) : null
}

const config = loadConfig(process.env)
const simulator = config.REACTOR_API_KEY
  ? createReactorSimulator({ apiKey: config.REACTOR_API_KEY, baseUrl: config.REACTOR_BASE_URL, model: config.REACTOR_MODEL })
  : null
const film = createFilm({ simulator, framesDir: 'public/frames', clipsDir: 'public/clips', seconds: config.CLIP_SECONDS, timeoutMs: config.CLIP_TIMEOUT_SECONDS * 1000 })
const introEnd = stillFrom('public/clips/intro.mp4', 'last').then((frame) => new Uint8Array(frame))
const opening = async (): Promise<View> => ({ room: 'bedroom', frames: { bedroom: await introEnd } })
const ask = askFor(config)
const clipsDir = join(config.DATA_DIR, 'clips')
/** Levels from photos need both Claude and FastPAN2: they have no stored clips. */
const levels = ask && simulator
  ? createLevels({ ask, camera: simulator, authorModel: config.DEBRIEF_MODEL, fastModel: config.FAST_MODEL, clipsDir, seconds: config.CLIP_SECONDS, timeoutMs: config.CLIP_TIMEOUT_SECONDS * 1000 })
  : null
const games = createGames({ ask, film, opening, fastModel: config.FAST_MODEL, debriefModel: config.DEBRIEF_MODEL, clipsDir })

serve({ fetch: createApp(games, levels).fetch, hostname: config.HOST, port: config.PORT }, ({ port }) => {
  console.info(`90 SECONDS: http://localhost:${port}`)
  console.info(`Video: ${simulator ? config.REACTOR_MODEL : 'stored clips only'}. Claude: ${config.LLM}.`)
})
