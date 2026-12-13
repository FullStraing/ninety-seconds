import { join } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { createClaudeAgents } from './agents/claude.ts'
import { createSubscriptionAgents } from './agents/claude-code.ts'
import type { Agents } from './agents/types.ts'
import type { Config } from './config.ts'
import { createMockAgents } from './mock/agents.ts'
import { createMockSimulator } from './mock/simulator.ts'
import { withCache } from './simulators/cache.ts'
import { createReactorSimulator } from './simulators/reactor.ts'
import type { Simulator } from './simulators/types.ts'

export function createSimulator(config: Config): Simulator {
  if (config.SIMULATOR === 'mock') return createMockSimulator()
  if (!config.REACTOR_API_KEY) throw new Error('REACTOR_API_KEY is missing in .env')
  const reactor = createReactorSimulator({
    apiKey: config.REACTOR_API_KEY,
    baseUrl: config.REACTOR_BASE_URL,
    model: config.REACTOR_MODEL,
    promptMode: config.PROMPT_MODE,
  })
  return withCache(reactor, join(config.DATA_DIR, 'clips'), config.PROMPT_MODE)
}

export function createAgents(config: Config): Agents {
  if (config.AGENTS === 'mock') return createMockAgents()
  if (config.AGENTS === 'subscription') return createSubscriptionAgents(config.LLM_MODEL)
  // A failed critique wastes a paid clip, so ride out short overloads.
  const client = new Anthropic({ maxRetries: 5, ...(config.ANTHROPIC_API_KEY ? { apiKey: config.ANTHROPIC_API_KEY } : {}) })
  return createClaudeAgents(config.LLM_MODEL, client)
}
