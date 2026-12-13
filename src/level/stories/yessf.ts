import type { Move, Story } from '../types.ts'

const USUAL = { needs: [], unlocks: null, moves_to: null, arrives: null, stops_danger: false, cost: 0, delay: 0 } satisfies Partial<Move>
const moves: readonly Move[] = [
  {
    ...USUAL, id: 'run_exit', place: 'hall', strategy: 'fast', headline: 'Run for the main exit', delay: -5, cost: 20, unlocks: 'press_release',
    does: 'run through the smoke to the glass exit doors',
    success: 'You get there first, coughing. The glass doors are jammed by the crowd outside, so you pull the fire alarm. It unlocks the back door behind the cafe.',
    blocked: 'The smoke is too thick to run through.',
    way: 'runs away from the camera between the white tables to the glass doors at the far end',
    attempt: 'runs into the thick smoke and pulls hard on the glass door handle',
    shows: 'stands at the closed glass doors and coughs, bent over in thick dark smoke', shows_blocked: 'stops in the smoke and steps back',
  },
  {
    ...USUAL, id: 'crawl_lounge', place: 'hall', strategy: 'safe', headline: 'Go low through the lounge', delay: 5, moves_to: 'lounge',
    does: 'crawl low under the smoke to the lounge with the red sofas',
    success: 'You crawl between the red sofas under the smoke. It is slow, but the air is cleaner down here.',
    blocked: 'You cannot see the way.',
    arrives: 'runs in bent low from the right edge, drops to hands and knees and crawls along the front of the red sofa',
    way: 'drops down and turns to the right', attempt: 'drops to hands and knees and crawls under the smoke',
    shows: 'crawls low on hands and knees past the red sofas', shows_blocked: 'stops on the floor',
  },
  {
    ...USUAL, id: 'grab_laptop', place: 'hall', strategy: 'creative', headline: 'Grab your laptop first', delay: 20, cost: 4, unlocks: 'find_plan',
    does: 'go back to the table for the laptop before leaving',
    success: 'You lose twenty seconds. The smoke drops, a chair falls, and everyone else is gone. But the floor plan on your screen shows a short way to the cafe.',
    blocked: 'The table is empty.',
    way: 'walks to the white table in the middle of the room', attempt: 'picks up a silver laptop from the white table and knocks over a wooden chair',
    shows: 'holds the laptop against the chest and looks up as the smoke sinks lower', shows_blocked: 'searches the empty table',
  },
  {
    ...USUAL, id: 'cut_through', place: 'hall', strategy: 'fast', headline: 'Take the short way to the cafe', needs: ['find_plan'], moves_to: 'cafe', cost: 4,
    does: 'go straight to the cafe by the short way on the floor plan',
    success: 'You follow the floor plan straight to the cafe.', blocked: 'You do not know a direct way from here. The lounge is the way you know.',
    arrives: 'comes in from the left edge of the frame carrying a laptop and walks quickly to the orange counter',
    way: 'turns to the left past the dark wall', attempt: 'walks fast along the dark wall on the left', shows: 'walks quickly to the orange counter', shows_blocked: 'stops at the dark wall and turns back',
  },
  {
    ...USUAL, id: 'find_plan', place: 'hall', strategy: 'creative', headline: 'Look for a floor plan on the wall', delay: 10, cost: 8,
    does: 'look for a floor plan on the wall by the dark pillar',
    success: 'You find the floor plan by the pillar. There is a short way to the cafe.', blocked: 'There is too much smoke to read.',
    way: 'walks to the dark pillar on the left', attempt: 'leans close to the dark wall and reads it', shows: 'points at the dark wall and turns around', shows_blocked: 'waves the smoke away',
  },
  {
    ...USUAL, id: 'crawl_cafe', place: 'lounge', strategy: 'safe', headline: 'Follow the clean air to the cafe', delay: 5, moves_to: 'cafe',
    does: 'stay low and go on to the cafe',
    success: 'The air gets clearer. You reach the cafe. There is a hidden back door in the wooden wall.', blocked: 'You cannot see the way.',
    arrives: 'comes in from the left edge of the frame, gets up from the floor and walks past the black cart to the orange counter',
    way: 'crawls along the red sofas to the left', attempt: 'crawls on along the red sofas', shows: 'gets up at the orange counter', shows_blocked: 'stops on the floor',
  },
  {
    ...USUAL, id: 'hit_window', place: 'lounge', strategy: 'fast', headline: 'Smash a window with a chair', delay: -5, cost: 18, needs: ['take_extinguisher'],
    does: 'break a street window with something heavy',
    success: 'The steel bottom of the extinguisher cracks the glass. Fresh air pours in, but the hole is too small to climb through.',
    blocked: 'The chair bounces off the thick glass. You need something much heavier.',
    way: 'walks past the red sofas to the big window on the right', attempt: 'lifts a wooden chair and swings it at the window',
    shows: 'steps back from the cracked window', shows_blocked: 'stumbles back as the chair bounces off the glass',
  },
  {
    ...USUAL, id: 'to_corner', place: 'lounge', strategy: 'creative', headline: 'Fetch the fire extinguisher', moves_to: 'corner', cost: 3,
    does: 'go to the corner room with the red fire extinguisher',
    success: 'You reach the corner room. A red fire extinguisher hangs beside the steel counter.', blocked: 'You cannot see the way.',
    arrives: 'comes in from the left edge of the frame, bent low, and walks to the steel counter at the back wall',
    way: 'turns to the dark wall on the left', attempt: 'walks bent low along the dark wall', shows: 'stands beside the steel counter', shows_blocked: 'stops at the dark wall',
  },
  {
    ...USUAL, id: 'run_lounge_cafe', place: 'lounge', strategy: 'fast', headline: 'Stand up and run to the cafe', delay: -5, cost: 14, moves_to: 'cafe',
    does: 'run upright through the smoke to the cafe',
    success: 'You run through the smoke with your eyes shut and reach the cafe. Your chest burns.', blocked: 'The smoke is too thick.',
    arrives: 'comes in from the left edge of the frame running, stops at the orange counter and coughs',
    way: 'stands up and runs past the red sofas', attempt: 'stands up and runs', shows: 'coughs at the orange counter', shows_blocked: 'stops in the smoke',
  },
  {
    ...USUAL, id: 'take_extinguisher', place: 'corner', strategy: 'creative', headline: 'Take the red fire extinguisher',
    does: 'take the fire extinguisher off the wall',
    success: 'You lift the extinguisher off its hook. It is heavy. The fire is inside the duct, so it will not stop the smoke.', blocked: 'It is gone.',
    way: 'walks to the red fire extinguisher beside the steel counter', attempt: 'takes the red fire extinguisher off the wall', shows: 'holds the red fire extinguisher with both hands', shows_blocked: 'looks at the empty hook',
  },
  {
    ...USUAL, id: 'back_lounge', place: 'corner', strategy: 'safe', headline: 'Crawl back to the lounge', moves_to: 'lounge', delay: 5,
    does: 'go back to the lounge with the red sofas', success: 'You are back between the red sofas, low under the smoke.', blocked: 'You cannot see the way.',
    arrives: 'runs in bent low from the right edge, drops to hands and knees and crawls along the front of the red sofa',
    way: 'turns around', attempt: 'drops down and crawls back', shows: 'crawls past the red sofas', shows_blocked: 'stops on the floor',
  },
  {
    ...USUAL, id: 'run_corner_cafe', place: 'corner', strategy: 'fast', headline: 'Run straight to the cafe', moves_to: 'cafe', delay: -5, cost: 12,
    does: 'run from the corner room to the cafe', success: 'You hold your breath and run. The cafe is next door.', blocked: 'You cannot see the way.',
    arrives: 'comes in from the left edge of the frame running, stops at the orange counter and coughs',
    way: 'turns around', attempt: 'runs out of the corner', shows: 'coughs at the orange counter', shows_blocked: 'stops',
  },
  {
    ...USUAL, id: 'press_release', place: 'cafe', strategy: 'safe', headline: 'Find the door release behind the counter', delay: 5,
    does: 'look behind the counter and press the green door release',
    success: 'You find the green release button under the counter. The hidden back door clicks open.', blocked: 'You cannot find it.',
    way: 'walks along the orange counter to its far end', attempt: 'reaches under the counter and presses a button', shows: 'looks at the wooden wall at the back as a door in it opens a little', shows_blocked: 'searches under the counter',
  },
  {
    ...USUAL, id: 'force_door', place: 'cafe', strategy: 'fast', headline: 'Force the back door with your shoulder', delay: -5, cost: 22, unlocks: 'press_release',
    does: 'throw your weight against the hidden back door',
    success: 'The lock gives way at the third hit. Your shoulder hurts, and you have breathed in a lot of smoke.', blocked: 'It does not move.',
    way: 'runs past the orange counter to the wooden wall at the back', attempt: 'throws a shoulder against the door in the wooden wall', shows: 'holds one shoulder next to the wooden door, which is open a little', shows_blocked: 'bounces off the wooden door',
  },
  {
    ...USUAL, id: 'prop_cart', place: 'cafe', strategy: 'creative', headline: 'Block the smoke with the cart', cost: 2,
    does: 'push the black cart across the way to hold back the smoke',
    success: 'You push the black cart across the entrance. It slows the smoke a little.', blocked: 'It does not move.',
    way: 'walks to the black cart', attempt: 'pushes the black cart across the floor', shows: 'stands behind the black cart', shows_blocked: 'pushes the cart, and it stays',
  },
  {
    ...USUAL, id: 'leave_back', place: 'cafe', strategy: 'safe', headline: 'Leave by the back door', needs: ['press_release'],
    does: 'go out through the hidden back door in the wooden wall',
    success: 'You push the hidden door open.', blocked: 'The hidden back door is locked. Something has to release it first.',
    way: 'walks past the orange counter to the wooden wall at the back', attempt: 'pushes open the door in the wooden wall', shows: 'opens the door to bright daylight', shows_blocked: 'pulls at the wooden door, and it stays shut',
  },
]

/** The coworking space where this game was built, from photos with the people taken out. */
export const yessf: Story = {
  title: 'Demo Day', goal: 'Get out of the building', gauge: 'OXYGEN',
  premise: 'Ten minutes before the demo, black smoke pours from the ceiling duct in the main hall. Everyone runs for the same glass doors.',
  danger_at: 'hall',
  danger_starts: 'The white ceiling duct above the glass doors starts to smoke: dense dark grey smoke pours out of it',
  danger_grows: 'The dense dark smoke billows down from the duct and spreads under the whole ceiling',
  danger_goes_on: 'dense dark smoke keeps pouring from the white ceiling duct and hangs under the ceiling',
  places: [
    { id: 'hall', photo: 1, name: 'Main hall', air: null, look: 'A bright hall with a wooden floor, two white tables in front, two dark tables behind them, light wooden chairs, a glass wall with glass doors at the far end, a white ceiling duct above it, a dark wall on the left and a grey bench on the right.' },
    { id: 'lounge', photo: 2, name: 'Lounge', air: 'dense dark grey smoke rolls in from the left and spreads under the whole ceiling', look: 'A lounge with a wooden floor, two long red and orange sofas in the middle, dark walls and small tables on the left, big street windows with round paper lamps on the right.' },
    { id: 'corner', photo: 3, name: 'Corner room', air: 'dark grey smoke creeps in under the ceiling from the left', look: 'A small room with a dark wall and a black woven tapestry, a steel counter with orange cabinets, a red fire extinguisher beside it, a wooden shelf, a red armchair, a small table and a big black screen on the right wall.' },
    { id: 'cafe', photo: 4, name: 'Cafe', air: 'thin grey smoke drifts in under the dark ceiling', look: 'A cafe with black walls, a long orange counter with a white stone top, a drinks fridge on the left, a small black cart in front of it, and a wooden slatted wall with a door in it at the back.' },
  ],
  moves: [...moves], win: ['leave_back'],
  win_line: 'Cold air and daylight. You are out. The demo can wait.', lose_line: 'The smoke reaches the floor. You cannot go on. The fire crew carries you out.',
  win_shows: 'walks out through the open door in the wooden wall into bright daylight', lose_shows: 'sits down on the floor and leans against the nearest wall, tired, as smoke fills the room',
}
