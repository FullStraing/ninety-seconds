const MAX_VISUAL = 160

export interface Step {
  readonly share: number
  readonly action: string
  readonly aside?: string
  /** Something that happens by itself: action is then a whole sentence about it, not about the person. */
  readonly isEvent?: boolean
}
export interface CaptionRequest {
  readonly person: string
  readonly scene: string
  readonly lighting: string
  readonly seconds: number
  readonly steps: readonly Step[]
}

/** Fits a verb phrase from a model or a player into "The person ...". */
export const cleanAction = (text: string): string =>
  text.replace(/[\s<>|]+/g, ' ').trim().replace(/^(the |a )?(player|person|man|woman|he|she|they)\s+/i, '').replace(/[.\s]+$/, '').slice(0, MAX_VISUAL)

/** The structured caption FastPAN2 was trained on: one person, one fixed camera, timed events. */
export function writeCaption({ person, scene, lighting, seconds, steps }: CaptionRequest): string {
  const at = (index: number): number => Math.round(steps.slice(0, index).reduce((sum, { share }) => sum + share, 0) * seconds * 10) / 10
  return JSON.stringify({
    video_style: 'Realistic incident-record footage. One uninterrupted continuous shot, no cuts.',
    lighting,
    perspective_view: 'Fixed wide shot, the whole person visible',
    subjects_lifecycle: [{ subject_id: '<|Subject1|>', display_name: 'person', subject_attribute: person }],
    init_frame_visual_description: scene,
    events: steps.map(({ action, aside, isEvent }, index) => {
      const range = `${at(index)} to ${index === steps.length - 1 ? seconds : at(index + 1)}`
      return {
        event_index: index,
        time_range_sec: range,
        event_description: `${isEvent ? action : `The person ${action}`}.${aside ? ` Meanwhile: ${aside}.` : ''}`,
        camera_motion: [{ time_range_sec: range, camera_motion: ['static'] }],
        contained_actions: isEvent ? [] : [{ time_range_sec: range, action: `<|Subject1|> ${action}.` }],
      }
    }),
    quality: {
      video_quality: 'Sharp, realistic footage with natural motion and consistent object form.',
      text_logos_overlays: null,
      artifacts: null,
    },
  })
}
