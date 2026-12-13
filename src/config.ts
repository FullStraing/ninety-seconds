import { z } from 'zod'

const ApiKey = z.string().trim().regex(/^\S+$/, 'The key contains a space or line break').optional()

const EnvSchema = z.object({
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4200),
  DATA_DIR: z.string().default('data'),
  REACTOR_API_KEY: ApiKey,
  REACTOR_BASE_URL: z.url().default('https://api.reactor.inc'),
  REACTOR_MODEL: z.string().default('reactor/fast-pan2'),
  CLIP_SECONDS: z.coerce.number().int().min(5).max(20).default(5),
  /** After this long the player sees the fallback clip instead. */
  CLIP_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(300).default(90),
  /** api needs ANTHROPIC_API_KEY. subscription uses the local Claude Code sign-in. offline uses keywords only. */
  LLM: z.enum(['auto', 'api', 'subscription', 'offline']).default('auto'),
  ANTHROPIC_API_KEY: ApiKey,
  /** Reads the player's text and adds complications, so it has to be quick. */
  FAST_MODEL: z.string().default('claude-haiku-5-5'),
  DEBRIEF_MODEL: z.string().default('claude-opus-5-5'),
})

export type Config = Omit<z.infer<typeof EnvSchema>, 'LLM'> & { readonly LLM: 'api' | 'subscription' | 'offline' }

export function loadConfig(env: Record<string, string | undefined>): Config {
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined && value.trim() !== ''))
  const parsed = EnvSchema.safeParse(filled)
  if (!parsed.success) throw new Error(`Invalid settings in .env:\n${z.prettifyError(parsed.error)}`)
  const raw = parsed.data
  if (raw.LLM === 'api' && !raw.ANTHROPIC_API_KEY) throw new Error('LLM=api needs ANTHROPIC_API_KEY in .env')
  return { ...raw, LLM: raw.LLM === 'auto' ? (raw.ANTHROPIC_API_KEY ? 'api' : 'offline') : raw.LLM }
}
