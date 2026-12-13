import type { Move, Story } from '../types.ts'

const USUAL = { needs: [], unlocks: null, moves_to: null, arrives: null, stops_danger: false, cost: 0, delay: 0 } satisfies Partial<Move>
const moves: readonly Move[] = [
  {
    ...USUAL, id: 'ram_door', place: 'kitchen', strategy: 'fast', headline: 'Run through the smoke and ram the door', delay: -5, cost: 20, unlocks: 'press_release',
    does: 'run to the beige door and break it open with a shoulder',
    success: 'The electric lock breaks at the second hit. The door is open, but you have breathed in a lot of smoke.', blocked: 'The door does not move.',
    way: 'runs away from the camera along the white counter to the beige door', attempt: 'throws a shoulder hard against the beige door',
    shows: 'stumbles back coughing in dark smoke as the beige door swings open', shows_blocked: 'bounces off the beige door',
  },
  {
    ...USUAL, id: 'press_release', place: 'kitchen', strategy: 'safe', headline: 'Crawl low to the door release', delay: 10,
    does: 'stay under the smoke and press the door release switch beside the beige door',
    success: 'You crawl under the smoke and reach up to the switch. The electric lock clicks open.', blocked: 'The switch does nothing.',
    way: 'drops to the floor and crawls on hands and knees along the white cabinets to the beige door', attempt: 'crawls low on hands and knees under the smoke',
    shows: 'kneels beside the beige door and reaches up to the switch on the wall', shows_blocked: 'presses the switch again and again',
  },
  {
    ...USUAL, id: 'pull_plug', place: 'kitchen', strategy: 'creative', headline: 'Pull the plug of the machine', delay: 5, cost: 8, unlocks: 'press_release', stops_danger: true,
    does: 'pull the plug of the espresso machine out of the wall socket',
    success: 'Sparks, then silence. The smoke stops, the fuse blows, and the electric door lock falls open with it.', blocked: 'It is unplugged already.',
    way: 'walks to the wall socket on the left beside the espresso machine', attempt: 'bends down and pulls the black plug out of the wall socket',
    shows: 'holds up the loose black plug as the smoke from the espresso machine gets thinner', shows_blocked: 'looks at the loose plug',
  },
  {
    ...USUAL, id: 'open_window', place: 'kitchen', strategy: 'safe', headline: 'Open the window', delay: 5, cost: 2,
    does: 'open the window above the counter',
    success: 'Fresh air comes in. The machine smokes on, and the window is too high above the street to climb out.', blocked: 'The handle is stuck.',
    way: 'walks to the middle window above the counter', attempt: 'turns the window handle and opens the window', shows: 'leans toward the open window and breathes', shows_blocked: 'pulls at the window handle',
  },
  {
    ...USUAL, id: 'pour_water', place: 'kitchen', strategy: 'fast', headline: 'Pour water over the machine', cost: 22,
    does: 'pour water from the kettle over the smoking espresso machine',
    success: 'Water and live electricity. It bangs, and the smoke gets thicker. Never do that.', blocked: 'The kettle is empty.',
    way: 'walks to the steel kettle on the counter', attempt: 'lifts the steel kettle and pours water over the espresso machine', shows: 'jumps back as a thick cloud of smoke bursts from the espresso machine', shows_blocked: 'puts the empty kettle down',
  },
  {
    ...USUAL, id: 'go_corridor', place: 'kitchen', strategy: 'safe', headline: 'Go out to the corridor', needs: ['press_release'], moves_to: 'corridor',
    does: 'leave the kitchen through the beige door',
    success: 'You step into the corridor and shut the door on the smoke. The exit is at the far end.', blocked: 'The door has an electric lock, and it is shut. Release it, break it, or cut the power.',
    arrives: 'comes in from the left edge of the frame and walks along the corridor, away from the camera',
    way: 'walks along the white counter to the beige door', attempt: 'pulls the handle of the beige door', shows: 'walks out of the kitchen', shows_blocked: 'shakes the handle of the shut beige door',
  },
  {
    ...USUAL, id: 'back_kitchen', place: 'corridor', strategy: 'creative', headline: 'Go back for your things', moves_to: 'kitchen', cost: 12,
    does: 'go back into the kitchen', success: 'You are back in the smoke. Nothing here is worth it.', blocked: 'The door is shut.',
    arrives: 'comes in through the beige door and stops, one arm in front of the face',
    way: 'turns around', attempt: 'turns back', shows: 'stands in the smoke', shows_blocked: 'stops at the door',
  },
  {
    ...USUAL, id: 'kick_exit', place: 'corridor', strategy: 'fast', headline: 'Kick the exit door open', delay: -5, cost: 18, unlocks: 'pull_alarm',
    does: 'kick the grey exit door until the lock breaks',
    success: 'The lock bends at the third kick. Your knee hurts, but the door is loose.', blocked: 'It holds.',
    way: 'runs away from the camera to the grey exit door at the far end', attempt: 'kicks the grey exit door hard', shows: 'steps back from the grey exit door, which is open a little', shows_blocked: 'steps back from the shut exit door',
  },
  {
    ...USUAL, id: 'pull_alarm', place: 'corridor', strategy: 'safe', headline: 'Pull the red fire alarm', delay: 5,
    does: 'pull the red fire alarm on the corridor wall',
    success: 'The alarm rings through the building. The exit door unlocks by itself, and everyone else is warned.', blocked: 'It is ringing already.',
    way: 'walks to the small red alarm box on the wall', attempt: 'pulls down the handle of the small red alarm box on the wall', shows: 'steps back from the red alarm box and looks to the exit door', shows_blocked: 'looks at the red alarm box',
  },
  {
    ...USUAL, id: 'hit_lock', place: 'corridor', strategy: 'creative', headline: 'Open the lock with an extinguisher', cost: 6, delay: 5, unlocks: 'pull_alarm',
    does: 'take a red fire extinguisher and hit the lock of the exit door with it',
    success: 'Two hits with the steel bottom, and the lock falls off.', blocked: 'It is too heavy to lift.',
    way: 'walks to the red fire extinguisher on the wall', attempt: 'lifts the red fire extinguisher off the wall', shows: 'hits the lock of the grey exit door with the red fire extinguisher', shows_blocked: 'puts the red fire extinguisher down',
  },
  {
    ...USUAL, id: 'leave_exit', place: 'corridor', strategy: 'safe', headline: 'Leave by the exit door', needs: ['pull_alarm'],
    does: 'go out through the grey exit door',
    success: 'You push the exit door open.', blocked: 'The exit door is locked. The fire alarm would release it, or force.',
    way: 'walks away from the camera to the grey exit door at the far end', attempt: 'pushes the bar of the grey exit door', shows: 'opens the grey exit door to bright daylight', shows_blocked: 'pushes the grey exit door, and it stays shut',
  },
]

/** An empty office kitchen. */
export const kitchen: Story = {
  title: 'Coffee Break', goal: 'Get out of the office', gauge: 'OXYGEN',
  premise: 'You are alone in the office kitchen. The espresso machine short-circuits, black smoke pours out, and the electric door lock jams.',
  intro: ['Alone in the office.', 'The coffee machine blows.', 'The door lock jams.'],
  danger_at: 'kitchen',
  danger_starts: 'The espresso machine on the left end of the counter starts to smoke: dense dark grey smoke pours out of it',
  danger_grows: 'The dense dark smoke billows up past the window and spreads under the white ceiling',
  danger_goes_on: 'dense dark smoke keeps pouring from the espresso machine and hangs under the ceiling',
  places: [
    { id: 'kitchen', photo: 1, name: 'Kitchen', air: null, look: 'A bright office kitchen with a long white counter under the windows on the left, an espresso machine at its near end, a steel kettle and a sink, a beige door in the back wall, a steel fridge and a black microwave on the right, a grey concrete floor.' },
    { id: 'corridor', photo: 2, name: 'Corridor', air: null, look: 'A long corridor with glass doors on the left, red fire extinguishers and small red alarm boxes on the walls, and a grey exit door at the far end.' },
  ],
  moves: [...moves], win: ['leave_exit'],
  win_line: 'Daylight and clean air. You are out, and the kitchen can be repaired.', lose_line: 'The smoke reaches the floor. You cannot go on. The fire crew carries you out.',
  win_shows: 'walks out through the open exit door into bright daylight', lose_shows: 'sits down on the floor and leans against the nearest wall, tired, as smoke fills the room',
}
