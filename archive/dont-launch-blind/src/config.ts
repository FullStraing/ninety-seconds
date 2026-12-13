import { z } from 'zod'

const ApiKey = z.string().trim().regex(/^\S+$/, 'The key contains a space or line break').optional()

const EnvSchema = z.object({
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4173),
  DATA_DIR: z.string().default('data'),
  SIMULATOR: z.enum(['auto', 'mock', 'reactor']).default('auto'),
  /** subscription runs the agents through the local Claude Code sign-in, so no API key is needed. */
  AGENTS: z.enum(['auto', 'mock', 'claude', 'subscription']).default('auto'),
  ANTHROPIC_API_KEY: ApiKey,
  LLM_MODEL: z.string().default('claude-opus-5-5'),
  REACTOR_API_KEY: ApiKey,
  REACTOR_BASE_URL: z.url().default('https://api.reactor.inc'),
  REACTOR_MODEL: z.string().default('reactor/fast-pan2'),
  /** raw sends our outcome-free caption untouched. rewrite lets Reactor's LLM write the caption, outcome included. */
  PROMPT_MODE: z.enum(['raw', 'rewrite']).default('raw'),
  CLIP_SECONDS: z.coerce.number().int().min(5).max(20).default(10),
  SEEDS_PER_PLAN: z.coerce.number().int().min(1).max(4).default(2),
  MAX_ITERATIONS: z.coerce.number().int().min(1).max(5).default(3),
  CONTROL_CHECK: z.enum(['on', 'off']).default('on'),
  PASS_THRESHOLD: z.coerce.number().min(1).max(10).default(7),
})

export type Config = Omit<z.infer<typeof EnvSchema>, 'SIMULATOR' | 'AGENTS'> & {
  readonly SIMULATOR: 'mock' | 'reactor'
  readonly AGENTS: 'mock' | 'claude' | 'subscription'
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined && value.trim() !== ''))
  const parsed = EnvSchema.safeParse(filled)
  if (!parsed.success) throw new Error(`Invalid settings in .env:\n${z.prettifyError(parsed.error)}`)
  const raw = parsed.data
  const reactorReady = raw.REACTOR_API_KEY !== undefined
  if (raw.SIMULATOR === 'reactor' && !reactorReady) throw new Error('SIMULATOR=reactor needs REACTOR_API_KEY in .env')
  const simulator = raw.SIMULATOR === 'auto' ? (reactorReady ? 'reactor' : 'mock') : raw.SIMULATOR
  if (simulator === 'reactor' && raw.AGENTS === 'auto' && !raw.ANTHROPIC_API_KEY) {
    throw new Error('Real clips need a real critic. Add ANTHROPIC_API_KEY to .env, or set AGENTS=subscription to use your Claude plan')
  }
  return {
    ...raw,
    SIMULATOR: simulator,
    AGENTS: raw.AGENTS === 'auto' ? (raw.ANTHROPIC_API_KEY ? 'claude' : 'mock') : raw.AGENTS,
  }
}
