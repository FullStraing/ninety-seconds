import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addComplication } from '../src/engine/complications.ts'
import { writeDebrief } from '../src/engine/debrief.ts'
import { scoreOf } from '../src/engine/score.ts'
import { parseAction, parseOffline } from '../src/engine/parser.ts'
import { playTurn, START, withoutTurn } from '../src/engine/state.ts'
import { ACTIONS, DebriefSchema, ParsedActionSchema } from '../src/engine/types.ts'
import type { Action, Ending, FutureRecord, TurnRecord } from '../src/engine/types.ts'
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
    const parsed = { action: 'wet_towel', refusal: 'none', goes_to: 'none', detail: 'wets a shirt', visual: 'soaks a shirt' }
    expect(await parseAction('soak my shirt', START, answer(parsed), 'm')).toEqual(parsed)
    expect((await parseAction('kick the window', START, broken, 'm')).action).toBe('break_window')
  })
  it.each([
    ['take the elevator', 'use_elevator'], ['throw the chair at the window', 'break_window'], ['open the window', 'open_window'],
    ['climb out of the window', 'go_window'], ['call 911', 'call_rescue'], ['run to the front door', 'go_front_door'],
    ['get on the floor and crawl', 'crawl_low'], ['go to the bathroom', 'go_bathroom'], ['check the kitchen', 'go_kitchen'],
    ['позвонить спасателям', 'call_rescue'], ['разбить окно', 'break_window'], ['turn into a dragon', 'other'], ['выйти на лестницу', 'go_front_door'], ['whistle from the balcony', 'shout_help'],
    ['kick the front door down', 'go_front_door'], ['close the bedroom door', 'seal_door'], ['block the gap under the door', 'seal_door'], ['block the door gap with a wet towel', 'wet_towel'], ['hit the window with the chair', 'break_window'],
    ['throw water on the fire', 'go_kitchen'], ['contact the fire department', 'call_rescue'], ['signal with the lamp', 'signal_window'], ['run outside', 'go_front_door'], ['вызвать пожарных', 'call_rescue'],
    ['wave a bright cloth at the window to signal rescuers', 'signal_window'], ['signal to the firefighters below', 'signal_window'],
    ['smash the window so the firefighters see me', 'break_window'], ['break the window with a towel around my hand', 'break_window'],
    ['open the window and call for help', 'open_window'], ['climb out of the window toward the firefighters', 'go_window'],
    ['call 911 and tell them I am near the window', 'call_rescue'], ['go back to the bedroom', 'go_bedroom'], ['помахать тряпкой в окно', 'signal_window'],
  ])('reads "%s" offline as %s', (text, action) => expect(parseOffline(text).action).toBe(action))
})

describe('where the player goes', () => {
  it.each([['wet a towel', 'none'], ['go to the bathroom and wet a towel', 'bathroom'], ['run back to the bedroom and call 911', 'bedroom'], ['crawl to the window', 'window'],
    ['climb out to the balcony and wave', 'balcony'], ['smash the window', 'none'], ['пойти в ванную и намочить полотенце', 'bathroom']])(
    'reads "%s" offline as going to %s', (text, place) => expect(parseOffline(text).goes_to).toBe(place))
})

describe('the hints about other rooms', () => {
  const hallway = playTurn(START, 'go_front_door').world
  it.each(['call_rescue', 'wet_towel', 'open_window', 'break_window', 'signal_window'] as const)('suggests a phrase for %s that works', (action) => {
    const phrase = /"(.+)"/.exec(withoutTurn(hallway, action) ?? '')?.[1] ?? ''
    const parsed = parseOffline(phrase)
    expect(parsed.action).toBe(action)
    expect(withoutTurn(hallway, parsed.action, parsed.goes_to)).toBeNull()
  })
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
  it('scores by the rules, whatever Claude says, and shows the parts', async () => {
    const value = { verdict: 'v', decisions: [], top_3_lessons: ['a', 'b', 'c', 'd'], real_world_rule: 'r' }
    const review = await writeDebrief(history, 'rescued', answer(value), 'm')
    expect(review.top_3_lessons).toEqual(['a', 'b', 'c'])
    expect(review.score).toBe(review.score_parts.reduce((sum, { points }) => sum + points, 0))
  })
  it('gives different games different scores', () => {
    const game = (...actions: Action[]): TurnRecord[] => actions.reduce<TurnRecord[]>((past, action) => {
      const { world, outcome, line, clip } = playTurn(past.at(-1)?.after ?? START, action)
      return [...past, { turn: world.turn, input: action, action, outcome, line, complication: null, clip, after: world }]
    }, [])
    const total = (ending: Ending, ...actions: Action[]) => scoreOf(game(...actions), ending).score
    const best = total('rescued', 'call_rescue', 'seal_door', 'break_window')
    const late = total('rescued', 'wait', 'break_window', 'seal_door', 'call_rescue')
    const careless = total('escaped_window', 'go_front_door', 'call_rescue', 'break_window', 'go_window', 'wait')
    const lost = total('failed_smoke', 'wait', 'wait', 'wait', 'wait', 'wait')
    const tried = total('failed_smoke', 'call_rescue', 'go_front_door', 'go_front_door', 'go_front_door')
    expect(new Set([best, late, careless, lost, tried]).size).toBe(5)
    expect(best).toBeGreaterThan(late)
    expect(late).toBeGreaterThan(tried)
    expect(best).toBeLessThanOrEqual(100)
  })
  it('reviews every action without Claude', async () => {
    const review = await writeDebrief(history, 'failed_fire', broken, 'm')
    expect(DebriefSchema.parse(review).decisions).toHaveLength(ACTIONS.length)
    expect(review.decisions[0]?.player_did).toBe('I do go_front_door')
  })
  it('says which futures the player saw and avoided, and which they took anyway', async () => {
    const seen = (number: number, action: Action, dangerous: boolean, choice: 'taken' | 'discarded'): FutureRecord =>
      ({ number, at: 90, input: action, action, outcome: dangerous ? 'dangerous' : 'success', line: 'l', dangerous, choice, strategy: null, turn: choice === 'taken' ? number : null })
    const futures = [seen(1, 'go_kitchen', true, 'discarded'), seen(2, 'call_rescue', false, 'discarded'), seen(3, 'go_front_door', true, 'taken')]
    const review = await writeDebrief(history, 'rescued', null, 'm', futures)
    expect(review).toMatchObject({ futures_checked: 3, disasters_avoided: 1, avoided: [{ input: 'go_kitchen', note: 'You saw this future and avoided it. Good.' }] })
    expect(review.decisions[0]?.foresight).toBe('You saw the future and did it anyway.') // go_front_door, blocked
    expect(review.decisions.find(({ player_did }) => player_did === 'I do call_rescue')?.foresight).toBeUndefined()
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
    const value = { action: 'wait', refusal: 'none', goes_to: 'none', detail: 'd', visual: 'v' }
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
