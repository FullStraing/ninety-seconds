import type Anthropic from '@anthropic-ai/sdk'
import type { z } from 'zod'
import { CritiqueSchema, PlanSchema } from '../domain/schemas.ts'
import type { Mission } from '../domain/schemas.ts'
import type { StartImage } from '../simulators/types.ts'
import { CONTROL_PROMPT, CRITIC_PROMPT, PLANNER_PROMPT, REVISER_PROMPT } from './prompts.ts'
import type { Agents, PlanRequest } from './types.ts'

export type Content = Anthropic.Beta.BetaContentBlockParam
export type Effort = 'low' | 'medium' | 'high'

/** Sends one question to Claude and returns an answer checked against the schema. */
export type Ask = <Schema extends z.ZodType>(schema: Schema, system: string, content: readonly Content[], effort: Effort) => Promise<z.infer<Schema>>

const text = (value: string): Content => ({ type: 'text', text: value })
const image = (bytes: Uint8Array, mime: StartImage['mime']): Content => ({
  type: 'image',
  source: { type: 'base64', media_type: mime, data: Buffer.from(bytes).toString('base64') },
})

const missionText = (mission: Mission, seconds: number): string =>
  [
    `Goal: ${mission.goal}`,
    `Scene: ${mission.scene || 'Use the starting image.'}`,
    mission.proposedPlan ? `Proposed plan: ${mission.proposedPlan}` : 'No proposed plan. Write the most direct one.',
    `Clip length: ${seconds} seconds`,
  ].join('\n')

const shared = ({ mission, seconds, image: start, bannedWords }: PlanRequest): Content[] => [
  ...(start ? [text('Starting image:'), image(start.bytes, start.mime)] : []),
  text(missionText(mission, seconds)),
  ...(bannedWords.length > 0 ? [text(`Your last draft named outcomes: ${bannedWords.join(', ')}. Rewrite it without these words.`)] : []),
]

/** The four agents. They differ only in what they ask, not in how Claude is reached. */
export function composeAgents(name: string, ask: Ask): Agents {
  return {
    name,
    plan: (request) => ask(PlanSchema, PLANNER_PROMPT, shared(request), 'low'),
    revise: (request) =>
      ask(PlanSchema, REVISER_PROMPT, [
        ...shared(request),
        text(`Previous plan:\n${JSON.stringify(request.previous)}`),
        text(`Verifier: ${request.verdict.reason}\nCritic notes:\n${JSON.stringify(request.critiques)}`),
      ], 'low'),
    control: (request) =>
      ask(PlanSchema, CONTROL_PROMPT, [
        ...shared({ ...request, mission: { ...request.mission, proposedPlan: '' } }),
        text(`Plan that passed:\n${JSON.stringify(request.approved)}`),
      ], 'low'),
    critique: ({ mission, plan, seconds, frames }) =>
      ask(CritiqueSchema, CRITIC_PROMPT, [
        text(`Goal: ${mission.goal}\nClip length: ${seconds} seconds\nCommanded actions:\n${JSON.stringify(plan.timed_actions)}`),
        ...frames.flatMap(({ time, jpeg }) => [text(`t = ${time}s`), image(jpeg, 'image/jpeg')]),
      ], 'medium'),
  }
}
