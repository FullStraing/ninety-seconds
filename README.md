# 90 SECONDS

You wake up to smoke. Before every decision, you can see its future. You propose an action in your own words, a game engine decides what would happen, and FastPAN2 films that future. Then you decide: DO IT, or CHANGE MY MIND. An instructor reviews every choice at the end.

Built for the IFM PAN 2 hackathon, December 13, 2026.

**Picking up this project? Start with [docs/CONTEXT.md](docs/CONTEXT.md)** (in Russian): the hackathon, how the idea changed, what is tested and what is not.

## Run

Needs Node 24+, pnpm and ffmpeg.

```bash
pnpm install
cp .env.example .env
pnpm start
```

Open http://localhost:4200. Without keys the game still plays from start to finish, on stored FastPAN2 clips and keyword rules.

## Before a level

Every level opens with a short story: three lines light up one by one in the dark, then the clock, the goal and BEGIN. The lines of the ready levels are written by hand, and Claude writes them for a level made from photos (`intro` in `src/level/types.ts`, screen in `src/ui/Briefing.tsx`). SKIP, Enter or Escape jumps to the clock, and replays go straight to the game.

## How a turn works

A turn has three states:

- **Propose.** The player types an action and presses SEE THE FUTURE.
- **Preview.** The steps below run and FastPAN2 films the outcome, labelled FUTURE, with its cost marked on the clock and the oxygen bar. The game state does not change.
- **Decide.** DO IT applies the outcome that was already computed and keeps the same clip: nothing is filmed again. CHANGE MY MIND throws the future away and costs 5 seconds of game time, but no decision, oxygen or step. If thinking empties the clock, the game ends.

Every future starts from the last frame the player saw in the present, so all the futures the player checks branch from the same moment. A discarded future leaves that frame alone. The line under the clock shows discarded futures as small branches, and the report draws them on its graph.

What happens in Preview:

1. **Parser** (Claude Haiku 5.5) turns free text into one of 16 actions. If Claude cannot be reached, keyword rules take over.
2. **Engine** (plain code, `src/engine/state.ts`) is the only source of truth. It tracks fire, smoke, oxygen, time and location, and picks the outcome.
3. **Game master** (Claude) sometimes adds a complication. It can cost at most 10 oxygen and cannot change the rules.
4. **Prompt builder** (code) writes FastPAN2's structured caption: the player's move, the outcome, and the fixed facts of the world, every time.
5. **FastPAN2** on Reactor films five seconds of the future, starting from the last frame the player saw. When the player changes rooms, it also films the walk out, at the same time, and the two parts are joined. Rooms already visited are remembered.
   The likely moments of the fire level are the exception: they were filmed in advance, and the best of several takes was kept. `STORED_SCENES` in `src/video/scenes.ts` lists them. Each fits one moment only: this action right after exactly these.
6. If the clip fails or takes over 90 seconds, the stored clip of the same kind plays.

A move that means nothing in this place is refused. It costs nothing and is not filmed. After the three futures are used, up to three possible moves can be pressed instead of typed, and those with a stored film come first.

## The report

Every level ends with a report drawn like the evacuation plan on a wall (`src/report` for the rules, `src/ui/report` for the drawings). Claude does not write it. It shows:

- the plan of the place with the way the player took, or the player's own photos joined by the route;
- air over the 90 seconds, with the futures that were seen and never happened as dashed lines;
- a picture, a verdict and a cost for every move;
- the player's way beside the shortest way that works, found by the same rules;
- safety signs picked by the player's moves, mistakes first. Each names its source: Ready.gov, NFPA, the U.S. Fire Administration or Cheshire Fire.

SKIP TO REPORT is on every screen of a game. The rules play the remaining moves at once, sometimes with a mistake, so the reports differ. What the player did before stays. Moves played by the game are marked AUTO.

## Three futures

Once per game the player can press SHOW ME THREE FUTURES. The engine proposes three actions that are possible right now, one for each strategy, and decides all three before anything is filmed:

| | Time | Oxygen | Example in the coworking level |
| --- | --- | --- | --- |
| Fast and risky | least | most lost | Run for the main exit |
| Slow and safe | more | least lost | Go low through the lounge |
| Creative | most in this example | some lost | Grab your laptop first |

FastPAN2 films the three at the same time from the same moment, in about 15 seconds. The three futures at the start of the fire level and of the two photo levels were filmed in advance, and we kept the best of several takes. While anything is being made, the screen shows a spinner and a random tip for real emergencies (`src/ui/tips.ts`). The player watches them side by side and presses LIVE IT on one. That outcome is applied once, with the clip already filmed. The other two never happen, and the time line keeps them as branches. The rules are in `src/engine/strategies.ts` for the fire level and in `threeFrom` in `src/level/engine.ts` for levels from photos.

## Why the engine decides, not the model

We first tried to let FastPAN2 predict accidents. In 12 clips of dangerous plans that did not name an accident, none showed one. In 2 clips that named it, both did. That is a small test, but it settled the design: FastPAN2 is the camera, and code is the judge.

## Levels from photos

YOUR PLACE on the start screen takes up to 8 photos of empty rooms. Claude writes a story, a map and rules for them, code checks that the level can be won, and FastPAN2 brings the first photo to life with the danger starting. After that it plays like the fire level, three futures included. It takes about a minute. It needs both Claude and a Reactor key, and it is not part of the web edition. HEIC photos need macOS.

Two examples are on the start screen: an office kitchen and the coworking space where the hackathon took place. Their stories were written in advance (`src/level/stories`), and so were their main films: `src/level/tapes.ts` lists them, and the files are in `public/demo`. The best of several takes was kept. An action without a stored film is filmed live from the same frame.

If all the photos given to YOUR PLACE are the ones of a prepared level (`public/places`), in any order and with no idea typed, that prepared level opens at once (`recognise` in `src/level/examples.ts`). No new story is written then.

For the stored three futures FastPAN2 got one frame and one action, and not how it ends. The costs come from the game's rules, not from the film. Three of the four coworking photos (hall, lounge and corner room) were edited with an image model to take out the people who were in them, and the fourth is a crop with nobody in it. The game never films real people.

What works and what is untested is in [docs/CONTEXT.md](docs/CONTEXT.md).

## Web edition

`pnpm build:web` makes a static site in `dist-web`. It has no server, no keys and no Claude: the same rules run in the browser, keywords read the move, and clips that FastPAN2 filmed in advance show the result.

## Rules for every scenario

- **One map.** Every room has one fixed camera. Exits, objects and the danger have one place and one reason.
- **One source of danger.** The fire is in the kitchen, next to the front door. It grows, but it never moves.
- **Continuity.** A clip starts where the last one ended. Broken things stay broken.
- **Only what a real person could do.** Jumping, violence and magic are refused, cost no turn and are never filmed.
- **Name only what is in the shot.** FastPAN2 draws what it reads: the word "kitchen" put a stove next to the bed.

What works is fixed. Chance decides only the complications (half of turns 2 to 4, up to 10 oxygen) and how each clip looks.

## Clips

`pnpm library stills` makes one still per room. `pnpm library clips` makes the stored clips. Files that already exist are kept. Each clip uses Reactor credits.

## Other folders

- `docs/source`: the original idea and the game spec.
- `docs/evidence`: frames from our FastPAN2 tests.
- `archive/dont-launch-blind`: the first project, closed this morning.

## Develop

`pnpm test`, `pnpm typecheck`, `pnpm coverage`.

This is a game, not fire safety training. Follow your local fire service.
