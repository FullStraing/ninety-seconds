import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addComplication } from '../src/engine/complications.ts'
import { writeDebrief } from '../src/engine/debrief.ts'
import { parseAction, parseOffline } from '../src/engine/parser.ts'
import { playTurn, START } from '../src/engine/state.ts'
import { ACTIONS, DebriefSchema, ParsedActionSchema } from '../src/engine/types.ts'
import type { TurnRecord } from '../src/engine/types.ts'
import { childEnv, createSubscriptionAsk } from '../src/llm/subscription.ts'
import type { RunClaude } from '../src/llm/subscription.ts'
import type { Ask } from '../src/llm/types.ts'

const answer = (value: unknown): Ask => async ({ schema }) => schema.parse(value)
const broken: Ask = async () => { throw new Error('limit reached') }
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined) })
afterEach(() => { vi.restoreAllMocks() })

const history: TurnRecord[] = ACTIONS.map((action, index) => {
  const { world, outcome, line, clip } = playTurn(START, action)
  return { turn: index + 1, input: `I do ${action}`, action, outcome, line, complication: null, clip, after: world }
})

describe('parseAction', () => {
  it('uses Claude, and keywords when Claude fails', async () => {
    const parsed = { action: 'wet_towel', refusal: 'none', detail: 'wets a shirt', visual: 'soaks a shirt' }
    expect(await parseAction('soak my shirt', START, answer(parsed), 'm')).toEqual(parsed)
    expect((await parseAction('kick the window', START, broken, 'm')).action).toBe('break_window')
  })
  it.each([
    ['take the elevator', 'use_elevator'], ['throw the chair at the window', 'break_window'], ['open the window', 'open_window'],
    ['climb out of the window', 'go_window'], ['call 911', 'call_rescue'], ['run to the front door', 'go_front_door'],
    ['get on the floor and crawl', 'crawl_low'], ['go to the bathroom', 'go_bathroom'], ['check the kitchen', 'go_kitchen'],
    ['позвонить спасателям', 'call_rescue'], ['разбить окно', 'break_window'], ['turn into a dragon', 'other'], ['выйти на лестницу', 'go_front_door'], ['whistle from the balcony', 'shout_help'],
    ['kick the front door down', 'go_front_door'], ['close the bedroom door', 'other'], ['block the gap under the door', 'wet_towel'], ['hit the window with the chair', 'break_window'],
    ['throw water on the fire', 'go_kitchen'], ['contact the fire department', 'call_rescue'], ['signal with the lamp', 'shout_help'], ['run outside', 'go_front_door'], ['вызвать пожарных', 'call_rescue'],
  ])('reads "%s" offline as %s', (text, action) => expect(parseOffline(text).action).toBe(action))
})

describe('refusals', () => {
  it.each([['jump off the balcony', 'jump'], ['спрыгнуть с балкона', 'jump'], ['kill the neighbour', 'violence'], ['fly away', 'unreal'], ['smash the window', 'none'], ['hang from the railing', 'none']])(
    'reads "%s" offline as %s', (text, refusal) => expect(parseOffline(text).refusal).toBe(refusal))
})

describe('addComplication', () => {
  const second = playTurn(START, 'wait').world
  it('limits what the model may cost the player', async () => {
    const ask = answer({ complication: 'The lights go out.', oxygen_cost: 500 })
    expect(await addComplication('x', second, ask, 'm', () => 0)).toEqual({ text: 'The lights go out.', oxygen: 10 })
  })
  it('spares the first move, and goes on without one when Claude fails', async () => {
    const ask = answer({ complication: 'The lights go out.', oxygen_cost: 5 })
    expect(await addComplication('x', START, ask, 'm', () => 0)).toBeNull()
    expect(await addComplication('x', second, ask, 'm', () => 0.9)).toBeNull()
    expect(await addComplication('x', second, broken, 'm', () => 0)).toBeNull()
  })
})

describe('writeDebrief', () => {
  it('keeps the score between 0 and 100', async () => {
    const value = { score: 140, verdict: 'v', decisions: [], top_3_lessons: ['a', 'b', 'c', 'd'], real_world_rule: 'r' }
    expect(await writeDebrief(history, 'rescued', answer(value), 'm')).toMatchObject({ score: 100, top_3_lessons: ['a', 'b', 'c'] })
  })
  it('reviews every action without Claude', async () => {
    const review = await writeDebrief(history, 'failed_fire', broken, 'm')
    expect(DebriefSchema.parse(review).decisions).toHaveLength(ACTIONS.length)
    expect(review.decisions[0]?.player_did).toBe('I do go_front_door')
  })
})

describe('createSubscriptionAsk', () => {
  const lines = (...events: unknown[]) => events.map((event) => JSON.stringify(event)).join('\n')
  const question = { schema: ParsedActionSchema, model: 'claude-haiku-5-5', system: 's', text: 'hello' }
  const setup = (output: string) => {
    const run = vi.fn<RunClaude>(async () => output)
    return { run, ask: createSubscriptionAsk(run) }
  }
  it('returns a checked answer and gives Claude Code no tools', async () => {
    const value = { action: 'wait', refusal: 'none', detail: 'd', visual: 'v' }
    const { ask, run } = setup(lines({ type: 'system' }, { type: 'result', is_error: false, structured_output: value }))
    expect(await ask(question)).toEqual(value)
    const args = run.mock.calls[0]![0]
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args).toContain('claude-haiku-5-5')
  })
  it('explains limits, silence and bad answers', async () => {
    await expect(setup(lines({ type: 'result', is_error: true, result: "You've hit your session limit" })).ask(question)).rejects.toThrow(/session limit/)
    await expect(setup('').ask(question)).rejects.toThrow(/no answer/)
    await expect(setup(lines({ type: 'result', is_error: false, structured_output: {} })).ask(question)).rejects.toThrow(/unusable/)
  })
  it('keeps every key away from the child process', () => {
    expect(childEnv({ HOME: '/h', ANTHROPIC_API_KEY: 'a', REACTOR_API_KEY: 'b' })).toEqual({ HOME: '/h' })
  })
})
