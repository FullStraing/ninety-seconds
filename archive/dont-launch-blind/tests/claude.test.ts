import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { createClaudeAgents } from '../src/agents/claude.ts'
import { critique, mission, plan } from './fixtures.ts'

const reply = (body: unknown, stop_reason = 'end_turn') =>
  new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason, content: [{ type: 'text', text: JSON.stringify(body) }], usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { 'Content-Type': 'application/json' } })

function setup(response: Response) {
  const fetchMock = vi.fn<typeof fetch>(async () => response)
  const client = new Anthropic({ apiKey: 'test', fetch: fetchMock, maxRetries: 0 })
  return { agents: createClaudeAgents('claude-opus-5-5', client), body: () => JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) }
}

describe('Claude agents', () => {
  it('returns a checked plan', async () => {
    const { agents, body } = setup(reply(plan))
    expect(await agents.plan({ mission, seconds: 10, image: null, bannedWords: ['safely'] })).toEqual(plan)
    expect(body().output_config.format.type).toBe('json_schema')
    expect(JSON.stringify(body().messages)).toContain('safely')
  })
  it('sends labelled frames to the critic, but not the planner\'s own risk guess', async () => {
    const { agents, body } = setup(reply(critique))
    await agents.critique({ mission, plan, seconds: 10, frames: [{ time: 2.5, jpeg: new Uint8Array([1]) }] })
    const sent = JSON.stringify(body().messages)
    expect(sent).toContain('t = 2.5s')
    expect(sent).not.toContain('tipping')
  })
  it('explains refusals and bad keys', async () => {
    await expect(setup(reply(plan, 'refusal')).agents.plan({ mission, seconds: 10, image: null, bannedWords: [] })).rejects.toThrow(/declined/)
    const denied = new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'bad' } }), { status: 401 })
    await expect(setup(denied).agents.plan({ mission, seconds: 10, image: null, bannedWords: [] })).rejects.toThrow(/ANTHROPIC_API_KEY/)
  })
})
