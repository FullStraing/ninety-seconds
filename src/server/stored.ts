import type { Film } from '../video/fastpan.ts'
import { storedClip } from '../video/scenes.ts'
import { createGames } from './game.ts'
import type { Games } from './game.ts'

const CLIPS = '/clips'
const film: Film = async ({ clip, room, windowOpen, prepared }) =>
  ({ source: 'fallback', path: `${CLIPS}/${prepared ?? storedClip(clip, room, windowOpen)}.mp4`, view: { room, frames: {} } })

/** The whole game without a server, keys or Claude: keywords read the move, stored clips show it. */
export const createStoredGames = (): Games => createGames({
  ask: null, film, opening: async () => ({ room: 'bedroom', frames: {} }), fastModel: '', debriefModel: '', clipsDir: CLIPS,
})
