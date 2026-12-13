import { z } from 'zod'

export const MAX_PHOTOS = 8
export const MAX_PLACES = 4
export const MAX_TURNS = 6
export const TURN_SECONDS = 15
/** What changing your mind costs. */
export const THINK_SECONDS = 5
/** The gauge drops by this much every turn, on top of what a move costs. */
export const DRAIN = 8

const Id = z.string().regex(/^[a-z][a-z0-9_]{0,30}$/)

const PlaceSchema = z.object({
  id: Id,
  photo: z.number().describe('Number of the photo of this place, counted from 1'),
  name: z.string().describe('One or two words'),
  air: z.string().nullable().describe('What reaches this place from the danger in the first place, as an event under 16 words, such as "dark grey smoke rolls in under the ceiling". Null if nothing does, and for the first place'),
  look: z.string().describe('What the photo shows: room, furniture, doors, windows and where they are. Under 60 words'),
})
const MoveSchema = z.object({
  id: Id,
  does: z.string().describe('What the player does, under 12 words'),
  strategy: z.enum(['fast', 'safe', 'creative']).describe('fast: quick but it costs more of the gauge. safe: slow but it costs less. creative: a human, non-obvious move that gives something else'),
  headline: z.string().describe('The same as a short command, 3 to 8 words, such as "Crawl low through the lounge"'),
  delay: z.number().describe('Seconds lost or saved against a normal turn, -5 to 20. Fast moves -5, slow ones 5 to 10, usually 0'),
  place: Id.describe('Place where it can be done'),
  needs: z.array(Id).describe('Moves that must be done first. Empty if none'),
  unlocks: Id.nullable().describe('Another move that no longer has to be done once this one works, for a physical reason. Usually null'),
  moves_to: Id.nullable().describe('Place where the player ends up, or null to stay'),
  arrives: z.string().nullable().describe('Only with moves_to: how the person comes in, seen in the new place, a verb phrase under 25 words that starts with "comes in from the left edge of the frame". Otherwise null'),
  stops_danger: z.boolean().describe('True if the danger stops and stays stopped after this works'),
  cost: z.number().describe('Extra gauge loss, 0 to 25'),
  success: z.string().describe('Told when it works, under 20 words'),
  blocked: z.string().describe('Told when something in needs is missing, with a fair hint at what. Under 20 words'),
  way: z.string().describe('How to get to the thing across the room, a verb phrase naming what is passed, under 18 words, such as "walks away from the camera past the table to the wall beside the glass doors"'),
  attempt: z.string().describe('The attempt as a visible verb phrase, under 14 words, such as "pulls the door handle"'),
  shows: z.string().describe('The visible result as a verb phrase with the person as subject, under 20 words'),
  shows_blocked: z.string().describe('The visible failure as a verb phrase, under 20 words'),
})

export const StorySchema = z.object({
  title: z.string().describe('Two or three words'),
  premise: z.string().describe('What has just happened, told to "you". Under 30 words'),
  intro: z.array(z.string()).describe('Exactly 3 lines that light up one by one on a black screen before the game, like film titles. 2 to 6 words each: where you are, what goes wrong, why you cannot just leave. Example: "Ten minutes to the demo.", "Smoke pours from the ceiling.", "Everyone runs for one door."'),
  goal: z.string().describe('What the player wants, under 10 words, such as "Get out of the office". Never how'),
  danger_at: Id.describe('Place where the danger is'),
  danger_starts: z.string().describe('The danger as a visible event starting by itself, a whole sentence with the exact object, under 20 words, such as "The black coffee machine starts to smoke: dense dark grey smoke pours out of it"'),
  danger_grows: z.string().describe('How it gets bigger in the next seconds, a whole sentence, under 20 words, such as "The dense smoke billows up and spreads under the ceiling"'),
  danger_goes_on: z.string().describe('The same danger going on, under 14 words, such as "dense smoke keeps pouring from the coffee machine"'),
  gauge: z.string().describe('One word for what runs out, such as SAFETY, WARMTH, BATTERY or LIGHT. Never TIME'),
  places: z.array(PlaceSchema),
  moves: z.array(MoveSchema),
  win: z.array(Id).describe('Moves that together win the game'),
  win_line: z.string(),
  lose_line: z.string(),
  win_shows: z.string().describe('Verb phrase, the person as subject'),
  lose_shows: z.string().describe('Verb phrase without injury or gore, the person as subject'),
})
/** What Claude answers. people_in lists the photos that cannot be used because someone is in them. */
export const AuthorSchema = z.object({
  people_in: z.array(z.number()).describe('Numbers of photos in which any real person can be seen, counted from 1'),
  unusable: z.array(z.number()).describe('Numbers of photos that show no place, counted from 1'),
  story: StorySchema.nullable().describe('Null only when no photo can be used'),
})
export type Story = z.infer<typeof StorySchema>
export type Move = Story['moves'][number]

const INTRO_LINES = 3
/** The lines before the game. A story without them opens with the sentences of its premise. */
export function introOf({ intro, premise }: Pick<Story, 'intro' | 'premise'>): readonly string[] {
  const lines = intro.map((line) => line.trim()).filter(Boolean)
  return (lines.length > 0 ? lines : premise.split(/(?<=[.!?])\s+/).filter(Boolean)).slice(0, INTRO_LINES)
}

export interface LevelWorld {
  readonly turn: number
  readonly time: number
  readonly gauge: number
  readonly place: string
  readonly done: readonly string[]
}
export type LevelEnding = 'won' | 'lost'
