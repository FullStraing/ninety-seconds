import type { Plan, TimedAction } from './schemas.ts'

const roundTenth = (value: number): number => Math.round(value * 10) / 10
const range = ({ start, end }: { start: number; end: number }): string => `${start} to ${end}`
const sentence = (text: string): string => `${text.trim().replace(/[.\s]+$/, '')}.`

/** PAN 2 needs events that cover the clip from 0 to its end with no gaps. */
export function fitActions(actions: readonly TimedAction[], seconds: number): readonly TimedAction[] {
  const ends = actions.map(({ end }, index) => (index === actions.length - 1 ? seconds : roundTenth(end)))
  const usable = ends.every((end, index) => end > (index === 0 ? 0 : (ends[index - 1] ?? 0)))
  const boundaries = usable ? ends : actions.map((_, index) => roundTenth((seconds * (index + 1)) / actions.length))
  return actions.map(({ action }, index) => ({
    start: index === 0 ? 0 : (boundaries[index - 1] ?? 0),
    end: boundaries[index] ?? seconds,
    action: action.trim().replace(/[.\s]+$/, ''),
  }))
}

/** Structured caption in the seven-key schema PAN 2 was trained on. */
export function buildCaption(plan: Plan, seconds: number): string {
  const { scene } = plan
  return JSON.stringify({
    video_style: `${sentence(scene.style)} One uninterrupted continuous shot.`,
    lighting: scene.lighting,
    perspective_view: scene.perspective,
    subjects_lifecycle: [
      { subject_id: '<|Subject1|>', display_name: scene.subject_name, subject_attribute: scene.subject_attributes },
    ],
    init_frame_visual_description: scene.initial_state,
    events: fitActions(plan.timed_actions, seconds).map((step, index) => ({
      event_index: index,
      time_range_sec: range(step),
      event_description: `The ${scene.subject_name} ${step.action}.`,
      camera_motion: [{ time_range_sec: range(step), camera_motion: [plan.camera] }],
      contained_actions: [{ time_range_sec: range(step), action: `<|Subject1|> ${step.action}.` }],
    })),
    quality: {
      video_quality: 'Sharp, realistic footage with natural motion and consistent object form.',
      text_logos_overlays: null,
      artifacts: null,
    },
  })
}

/** Plain prompt for FastPAN2's rewrite mode, where Reactor's LLM writes the caption. */
export function buildTextPrompt(plan: Plan, seconds: number): string {
  const { scene } = plan
  const steps = fitActions(plan.timed_actions, seconds).map((step) => `${step.start}-${step.end}s: the ${scene.subject_name} ${step.action}.`)
  return [sentence(scene.style), sentence(scene.perspective), sentence(scene.initial_state), ...steps].join(' ')
}
