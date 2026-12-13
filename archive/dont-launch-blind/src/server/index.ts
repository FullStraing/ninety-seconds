import { join } from 'node:path'
import { serve } from '@hono/node-server'
import { loadConfig } from '../config.ts'
import { createRunStore } from '../store.ts'
import { createAgents, createSimulator } from '../wiring.ts'
import { createApp } from './app.ts'

const config = loadConfig(process.env)
const app = createApp({
  agents: createAgents(config),
  simulator: createSimulator(config),
  store: createRunStore(join(config.DATA_DIR, 'runs')),
  settings: {
    seconds: config.CLIP_SECONDS,
    seedsPerPlan: config.SEEDS_PER_PLAN,
    maxIterations: config.MAX_ITERATIONS,
    threshold: config.PASS_THRESHOLD,
    promptMode: config.PROMPT_MODE,
    controlCheck: config.CONTROL_CHECK === 'on',
  },
})

serve({ fetch: app.fetch, hostname: config.HOST, port: config.PORT }, ({ port }) => {
  console.info(`Don't Launch Blind: http://localhost:${port}`)
  console.info(`Simulator: ${config.SIMULATOR}. Agents: ${config.AGENTS}.`)
})
