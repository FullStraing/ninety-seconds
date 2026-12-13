import { describe, expect, it } from 'vitest'
import { buildCaption, buildTextPrompt, fitActions } from '../src/domain/caption.ts'
import { findOutcomeWords } from '../src/domain/neutrality.ts'
import { verify } from '../src/domain/verifier.ts'
import { critique, plan } from './fixtures.ts'

const policy = { threshold: 7, maxIterations: 3 }
const withAction = (action: string) => ({ ...plan, timed_actions: [{ start: 0, end: 10, action }] })

describe('fitActions', () => {
  it('closes gaps and stretches the last action to the clip end', () => {
    const fitted = fitActions([{ start: 0, end: 3, action: 'a.' }, { start: 5, end: 6, action: 'b' }], 10)
    expect(fitted).toEqual([{ start: 0, end: 3, action: 'a' }, { start: 3, end: 10, action: 'b' }])
  })
  it('splits evenly when the times are unusable', () => {
    const fitted = fitActions([{ start: 0, end: 20, action: 'a' }, { start: 20, end: 30, action: 'b' }], 10)
    expect(fitted.map(({ end }) => end)).toEqual([5, 10])
  })
})

describe('buildCaption', () => {
  const caption = JSON.parse(buildCaption(plan, 10))
  it('uses the seven PAN 2 keys in order', () => {
    expect(Object.keys(caption)).toEqual(['video_style', 'lighting', 'perspective_view', 'subjects_lifecycle', 'init_frame_visual_description', 'events', 'quality'])
  })
  it('covers the whole clip and starts actions with the subject id', () => {
    expect(caption.events.map((e: { time_range_sec: string }) => e.time_range_sec)).toEqual(['0 to 4', '4 to 10'])
    expect(caption.events[0].contained_actions[0].action).toMatch(/^<\|Subject1\|> drives/)
  })
  it('never leaks the expected risk or the plan summary into either prompt', () => {
    expect(buildCaption(plan, 10)).not.toMatch(/tipping|Direct climb/)
    expect(buildTextPrompt(plan, 10)).not.toMatch(/tipping|Direct climb/)
  })
})

describe('findOutcomeWords', () => {
  it('accepts pure control inputs', () => expect(findOutcomeWords(plan)).toEqual([]))
  it.each(['crosses safely', 'climbs without tipping', 'tips over', 'slips on gravel', 'reaches the top', 'climbs without ever losing grip', 'stops on the flat ground', 'brakes to a stop upright'])(
    'flags "%s"', (action) => expect(findOutcomeWords(withAction(action)).length).toBeGreaterThan(0),
  )
})

describe('findOutcomeWords on scenes', () => {
  it('allows a nose tip and an upright start', () => {
    const scene = { ...plan.scene, subject_attributes: 'a rocket with a red nose tip', initial_state: 'The rocket stands upright on its pad.' }
    expect(findOutcomeWords({ ...plan, scene })).toEqual([])
  })
})

describe('verify', () => {
  const bad = { ...critique, stability: 3 }
  const broken = { ...critique, simulation_valid: false }
  it('approves when every usable rollout passes', () => expect(verify([critique, critique], 1, policy).decision).toBe('APPROVE'))
  it('judges by the worst rollout', () => {
    const verdict = verify([critique, bad], 1, policy)
    expect(verdict).toMatchObject({ decision: 'REVISE', failedRollouts: 1, worst: { stability: 3 } })
  })
  it('aborts after the last attempt', () => expect(verify([bad, bad], 3, policy).decision).toBe('ABORT'))
  it('does not treat a broken simulation as evidence of safety', () => {
    expect(verify([broken, broken], 1, policy).decision).toBe('INCONCLUSIVE')
    expect(verify([broken, null, critique], 1, policy).decision).toBe('INCONCLUSIVE')
    expect(verify([broken, null], 3, policy).decision).toBe('ABORT')
  })
  it('needs more than half usable, so one discarded crash cannot hide behind one good clip', () => {
    expect(verify([critique, broken], 1, policy).decision).toBe('INCONCLUSIVE')
    expect(verify([critique, null], 1, policy).decision).toBe('INCONCLUSIVE')
    expect(verify([critique], 1, policy).decision).toBe('APPROVE')
  })
})
