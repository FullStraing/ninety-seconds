import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { composeAgents } from './compose.ts'
import type { Ask } from './compose.ts'
import type { Agents } from './types.ts'

function describe(error: unknown): Error {
  if (error instanceof Anthropic.AuthenticationError) return new Error('Claude rejected the API key. Check ANTHROPIC_API_KEY in .env')
  if (error instanceof Anthropic.RateLimitError) return new Error('Claude rate limit reached. Wait a moment and run again')
  if (error instanceof Anthropic.APIConnectionError) return new Error('Could not reach the Claude API. Check the network')
  if (error instanceof Anthropic.APIError) return new Error(`Claude API error ${error.status ?? ''}: ${error.message}`)
  return error instanceof Error ? error : new Error(String(error))
}

export function createClaudeAgents(model: string, client: Anthropic): Agents {
  const ask: Ask = async (schema, system, content, effort) => {
    const response = await client.beta.messages
      .parse({
        model,
        max_tokens: 16_000,
        system,
        messages: [{ role: 'user', content: [...content] }],
        output_config: { effort, format: betaZodOutputFormat(schema) },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      })
      .catch((error: unknown) => { throw describe(error) })
    if (response.stop_reason === 'refusal') throw new Error('Claude declined this request')
    if (response.parsed_output === null) throw new Error(`Claude returned no usable answer (${response.stop_reason})`)
    return schema.parse(response.parsed_output)
  }

  return composeAgents(model, ask)
}
