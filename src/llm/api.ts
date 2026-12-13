import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { pictureBlock } from './picture.ts'
import type { Ask } from './types.ts'

function describe(error: unknown): Error {
  if (error instanceof Anthropic.AuthenticationError) return new Error('Claude rejected the API key. Check ANTHROPIC_API_KEY in .env')
  if (error instanceof Anthropic.RateLimitError) return new Error('Claude rate limit reached. Wait a moment and run again')
  if (error instanceof Anthropic.APIConnectionError) return new Error('Could not reach the Claude API. Check the network')
  if (error instanceof Anthropic.APIError) return new Error(`Claude API error ${error.status ?? ''}: ${error.message}`)
  return error instanceof Error ? error : new Error(String(error))
}

/** Asks through the Claude API, with the key from .env. */
export function createApiAsk(client: Anthropic): Ask {
  return async ({ schema, model, system, text, images = [] }) => {
    const response = await client.beta.messages
      .parse({
        model,
        max_tokens: 16_000,
        system,
        messages: [{ role: 'user', content: [...images.map(pictureBlock), { type: 'text', text }] }],
        output_config: { effort: 'low', format: betaZodOutputFormat(schema) },
      })
      .catch((error: unknown) => { throw describe(error) })
    if (response.stop_reason === 'refusal') throw new Error('Claude declined this request')
    if (response.parsed_output === null) throw new Error(`Claude returned no usable answer (${response.stop_reason})`)
    return schema.parse(response.parsed_output)
  }
}
