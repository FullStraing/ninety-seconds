import { describe, expect, it, vi } from 'vitest'
import { childEnv, createSubscriptionAgents } from '../src/agents/claude-code.ts'
import type { RunClaude } from '../src/agents/claude-code.ts'
import { critique, mission, plan } from './fixtures.ts'

const lines = (...events: unknown[]) => events.map((event) => JSON.stringify(event)).join('\n')
const success = (structured_output: unknown) => lines({ type: 'system', subtype: 'init' }, { type: 'result', subtype: 'success', is_error: false, result: '', structured_output })
const request = { mission, seconds: 10, image: null, bannedWords: ['safely'] }

function setup(output: string) {
  const run = vi.fn<RunClaude>(async () => output)
  return { run, agents: createSubscriptionAgents('claude-opus-5-5', run) }
}

describe('agents on the Claude subscription', () => {
  it('returns a checked plan and gives Claude Code no tools', async () => {
    const { agents, run } = setup(success(plan))
    expect(await agents.plan(request)).toEqual(plan)
    const [args, input] = run.mock.calls[0]!
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args[args.indexOf('--model') + 1]).toBe('claude-opus-5-5')
    expect(args).toContain('--strict-mcp-config')
    expect(input).toContain('safely')
  })
  it('sends labelled frames as images', async () => {
    const { agents, run } = setup(success(critique))
    await agents.critique({ mission, plan, seconds: 10, frames: [{ time: 2.5, jpeg: new Uint8Array([1]) }] })
    const sent = JSON.parse(run.mock.calls[0]![1])
    expect(sent.message.content).toContainEqual({ type: 'text', text: 't = 2.5s' })
    expect(sent.message.content.at(-1).type).toBe('image')
  })
  it('passes on the reason when the plan limit is reached', async () => {
    const limit = lines({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your session limit" })
    await expect(setup(limit).agents.plan(request)).rejects.toThrow(/session limit/)
  })
  it('rejects missing, broken and off-schema answers', async () => {
    await expect(setup('').agents.plan(request)).rejects.toThrow(/no answer/)
    await expect(setup('not json').agents.plan(request)).rejects.toThrow(/no answer/)
    await expect(setup(success({ summary: 'x' })).agents.plan(request)).rejects.toThrow(/unusable/)
  })
  it('keeps every key away from the child process', () => {
    expect(childEnv({ HOME: '/h', PATH: '/p', ANTHROPIC_API_KEY: 'a', REACTOR_API_KEY: 'b', CLAUDECODE: '1' })).toEqual({ HOME: '/h', PATH: '/p' })
  })
})
