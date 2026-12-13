import { cleanAction, writeCaption } from '../video/caption.ts'
import type { Step } from '../video/caption.ts'
import { late } from '../video/fastpan.ts'
import { saveClip, stillFrom } from '../video/ffmpeg.ts'
import type { Simulator } from '../video/types.ts'
import { isDangerOn } from './engine.ts'
import type { Story } from './types.ts'

const PERSON = 'one fictional adult with short dark hair, a plain grey t-shirt, dark blue trousers and white sneakers'
const RULES = 'Fixed rules, true in every frame: one person only, the same person in the same clothes. Real physics and normal human movement. The room, the furniture and the danger stay where they are unless the person moves or breaks something, and nothing appears out of nowhere. Fixed camera, no cuts.'
const ENTER = 'walks in from the left edge of the frame and goes deep into the room, away from the camera'
/** Keeps the person in view and away from the camera, so the next clip can start from here. */
const STAY = 'stops, the whole body visible from head to shoes, and looks around'
const LEAVE = 'turns around, walks toward the camera and passes it, leaving the space behind empty'
const MAX_SEED = 999_999

/** The player's photo of every place, replaced by the last frame filmed there. */
export interface LevelView {
  readonly place: string
  readonly frames: Readonly<Record<string, Uint8Array>>
  /** Places where the person has already been seen. */
  readonly visited: readonly string[]
}
export interface LevelShot {
  readonly story: Story
  readonly view: LevelView
  readonly place: string
  /** How the person gets to the thing. Without it FastPAN2 draws a second person there. */
  readonly way: string | null
  readonly attempt: string
  /** How the person comes into another place, when the story says so. */
  readonly arrives: string | null
  /** What the move leads to. Walking into another place is filmed the same way every time. */
  readonly result: string
  readonly isLast: boolean
  /** Moves done before this shot, and after it. */
  readonly before: readonly string[]
  readonly after: readonly string[]
  readonly path: string
}
/** There are no stored clips for a level made a minute ago: when filming fails, path is null and the last frame stays. */
export interface LevelClip {
  readonly path: string | null
  readonly view: LevelView
}
export interface LevelFilm {
  /** The danger starting in the player's own photo, with nobody there yet. */
  readonly opening: (story: Story, view: LevelView, path: string) => Promise<LevelClip>
  readonly turn: (shot: LevelShot) => Promise<LevelClip>
}

function prompt(story: Story, place: string, seconds: number, steps: readonly Step[]): string {
  const here = story.places.find(({ id }) => id === place)
  return writeCaption({
    person: PERSON, seconds, steps: steps.map((step) => ({ ...step, action: cleanAction(step.action) })),
    scene: `${here?.look ?? ''} ${RULES}`,
    lighting: 'The same natural light as in the first frame',
  })
}

export function createLevelFilm(camera: Simulator, seconds: number, timeoutMs: number): LevelFilm {
  const take = (story: Story, view: LevelView, where: string, steps: readonly Step[]): Promise<Uint8Array> => {
    const bytes = view.frames[where]
    if (!bytes) throw new Error(`No picture of ${where}`)
    return camera.simulate({ prompt: prompt(story, where, seconds, steps), seconds, seed: 1 + Math.floor(Math.random() * MAX_SEED), image: { bytes, mime: 'image/jpeg' } })
  }
  /** Films the parts side by side, joins them, and keeps the last frame for the next clip. */
  async function shoot(parts: () => readonly Promise<Uint8Array>[], view: LevelView, place: string, visited: readonly string[], path: string): Promise<LevelClip> {
    const limit = late(timeoutMs)
    try {
      await saveClip(await Promise.race([Promise.all(parts()), limit.promise]), path)
      const last = new Uint8Array(await stillFrom(path, 'last'))
      return { path, view: { place, frames: { ...view.frames, [place]: last }, visited } }
    } catch (error) {
      console.warn(`This turn has no clip: ${String(error)}`)
      return { path: null, view: { ...view, place } }
    } finally {
      limit.cancel()
    }
  }

  return {
    opening: (story, view, path) => shoot(() => [take(story, view, story.danger_at, [
      { share: 0.4, action: story.danger_starts, isEvent: true },
      { share: 0.6, action: story.danger_grows, isEvent: true },
    ])], view, story.danger_at, [], path),
    turn: (shot) => {
      const { story, view, place, path } = shot
      const parts = () => {
        const { arriving, leaving } = stepsOf(shot)
        return [...(leaving ? [take(story, view, view.place, leaving)] : []), take(story, view, place, arriving)]
      }
      return shoot(parts, view, place, [...new Set([...view.visited, place])], path)
    },
  }
}

function stepsOf({ story, view, place, way, attempt, arrives, result, isLast, before, after }: LevelShot): { readonly arriving: readonly Step[]; readonly leaving: readonly Step[] | null } {
  /** The danger has to be named as an event in every shot, or it is not filmed at all. */
  const goesOn = (where: string, done: readonly string[]) => {
    const seen = where === story.danger_at ? story.danger_goes_on : story.places.find(({ id }) => id === where)?.air
    return seen && isDangerOn(story, done) ? { aside: seen } : {}
  }
  const then = goesOn(place, before)
  const now = goesOn(place, after)
  const come: Step = { share: 0.4, action: ENTER, ...then }
  const act: readonly Step[] = [{ share: 0.25, action: attempt, ...then }, { share: 0.35, action: result, ...now }]
  if (view.place !== place) {
    const old = goesOn(view.place, before)
    const wasThere = view.visited.includes(view.place)
    return {
      arriving: [{ ...come, ...(arrives ? { share: 0.8, action: arrives } : {}) }, { share: arrives ? 0.2 : 0.6, action: isLast ? result : STAY, ...now }],
      leaving: wasThere ? [{ share: 0.4, action: attempt, ...old }, { share: 0.6, action: LEAVE, ...old }] : null,
    }
  }
  if (!view.visited.includes(place)) return { arriving: [come, ...act], leaving: null }
  return { arriving: way ? [{ share: 0.4, action: `turns and ${cleanAction(way)}`, ...then }, ...act] : act.map((step, index) => ({ ...step, share: index === 0 ? 0.4 : 0.6 })), leaving: null }
}
