import type { Plan } from './schemas.ts'

/**
 * PAN 2 tends to render whatever outcome the prompt names. If a plan says "crosses safely", a safe
 * clip proves nothing. Prompts may therefore contain only the scene and the commanded actions.
 */
const toPattern = (words: readonly string[]): RegExp => new RegExp(words.map((word) => `\\b${word}\\b`).join('|'), 'gi')

const OUTCOME_PATTERN = toPattern([
   
    'safe(?:ly)?', 'success\\w*', 'smoothly', 'stabl[ey]', 'steadily', 'flawless(?:ly)?',
    'without (?:\\w+ ){0,2}\\w+ing',
    '(?:tips|tipped|tipping)(?: over)?', 'tip over', 'toppl\\w+', 'roll(?:s|ed|ing)? over', 'flip(?:s|ped|ping)?', 'overturn\\w*', 'capsiz\\w+',
    'fall(?:s|ing)?', 'fell', 'slip(?:s|ped|ping)?', 'skid(?:s|ded|ding)?',
    'los(?:es|ing) (?:\\w+ )?(?:traction|balance|control|grip)',
    'crash\\w*', 'collid\\w+', 'collision', 'explod\\w+', 'explosion',
    'reach(?:es|ing)', 'arrives', 'makes it', 'completes', 'avoids',
])

/** Fine in a scene description, but an outcome when they describe how an action ends. */
const ACTION_OUTCOME_PATTERN = toPattern(['upright', 'on(?:to)? the flat ground', 'undamaged', 'intact'])

export function findOutcomeWords(plan: Plan): readonly string[] {
  const actions = plan.timed_actions.map(({ action }) => action).join('\n')
  const promptText = [plan.scene.subject_attributes, plan.scene.initial_state, actions].join('\n')
  const matches = [...(promptText.match(OUTCOME_PATTERN) ?? []), ...(actions.match(ACTION_OUTCOME_PATTERN) ?? [])]
  return [...new Set(matches.map((match) => match.toLowerCase()))]
}
