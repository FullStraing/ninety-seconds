import type { Story } from './types.ts'
import { kitchen } from './stories/kitchen.ts'
import { yessf } from './stories/yessf.ts'

/** A film made by FastPAN2 in advance. It fits only one moment: after exactly these moves. */
export interface Scene {
  /** The move it shows. Null is the opening. */
  readonly move: string | null
  readonly after: readonly string[]
  readonly file: string
  /** What can be seen in the film. FastPAN2 was given the moment and the action, not this. */
  readonly seen?: string
}
export interface Tape {
  readonly dir: string
  readonly scenes: readonly Scene[]
}

const YESSF: Tape = {
  dir: 'public/demo/yessf',
  scenes: [
    { move: null, after: [], file: 'open' },
    { move: 'run_exit', after: [], file: 'fast', seen: 'Reaches the doors, but stands up in the smoke.' },
    { move: 'crawl_lounge', after: [], file: 'safe', seen: 'Stays under the smoke all the way.' },
    { move: 'grab_laptop', after: [], file: 'creative', seen: 'Has the laptop, but is still in the hall.' },
    { move: 'crawl_lounge', after: ['run_exit', 'press_release'], file: 'fast-lounge' },
    { move: 'crawl_cafe', after: ['run_exit', 'press_release', 'crawl_lounge'], file: 'cafe' },
    { move: 'leave_back', after: ['run_exit', 'press_release', 'crawl_lounge', 'crawl_cafe'], file: 'fast-leave' },
    { move: 'crawl_cafe', after: ['crawl_lounge'], file: 'cafe' },
    { move: 'press_release', after: ['crawl_lounge', 'crawl_cafe'], file: 'safe-press' },
    { move: 'leave_back', after: ['crawl_lounge', 'crawl_cafe', 'press_release'], file: 'safe-leave' },
    { move: 'cut_through', after: ['grab_laptop', 'find_plan'], file: 'creative-cafe' },
    { move: 'press_release', after: ['grab_laptop', 'find_plan', 'cut_through'], file: 'creative-press' },
    { move: 'leave_back', after: ['grab_laptop', 'find_plan', 'cut_through', 'press_release'], file: 'creative-leave' },
  ],
}
/** The three ways out of the kitchen. After any of them the corridor looks the same. */
const KITCHEN_STARTS: readonly (readonly string[])[] = [['ram_door', 'press_release'], ['press_release'], ['pull_plug', 'press_release']]
const KITCHEN: Tape = {
  dir: 'public/demo/kitchen',
  scenes: [
    { move: null, after: [], file: 'open' },
    { move: 'ram_door', after: [], file: 'fast', seen: 'Reaches the door first, standing up as the smoke spreads.' },
    { move: 'press_release', after: [], file: 'safe', seen: 'Stays low. The smoke passes overhead.' },
    { move: 'pull_plug', after: [], file: 'creative', seen: 'Walks to the smoke, not away from it.' },
    ...KITCHEN_STARTS.flatMap((start): readonly Scene[] => [
      { move: 'go_corridor', after: start, file: 'corridor' },
      { move: 'pull_alarm', after: [...start, 'go_corridor'], file: 'alarm' },
      { move: 'leave_exit', after: [...start, 'go_corridor', 'pull_alarm'], file: 'exit' },
    ]),
  ],
}
const TAPES: ReadonlyMap<Story, Tape> = new Map([[yessf, YESSF], [kitchen, KITCHEN]])
export const tapeOf = (story: Story): Tape | null => TAPES.get(story) ?? null

/** The stored film for this exact moment, or null: then FastPAN2 films it now. */
export const sceneFor = (tape: Tape | null, move: string | null, done: readonly string[]): Scene | null =>
  tape?.scenes.find((scene) => scene.move === move && scene.after.join() === done.join()) ?? null
