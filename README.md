# 90 SECONDS

You wake up to smoke. You have five decisions, and you type them in your own words. A game engine decides what happens, FastPAN2 films it, and an instructor reviews every choice at the end.

Built for the IFM PAN 2 hackathon, December 13, 2026.

## Run

Needs Node 24+, pnpm and ffmpeg (only for making clips).

```bash
pnpm install
cp .env.example .env
pnpm start
```

Open http://localhost:4190. Without keys the game still plays from start to finish, on stored FastPAN2 clips and keyword rules.

## How a turn works

1. **Parser** (Claude Haiku 5.5) turns free text into one of 13 actions. If Claude cannot be reached, keyword rules take over.
2. **Engine** (plain code, `src/engine/state.ts`) is the only source of truth. It tracks fire, smoke, oxygen, time and location, and picks the outcome.
3. **Game master** (Claude) sometimes adds a complication. It can cost at most 10 oxygen and cannot change the rules.
4. **Prompt builder** (code) writes FastPAN2's structured caption: the player's move, the outcome, and the fixed facts of the world, every time.
5. **FastPAN2** on Reactor films five seconds, starting from a still of that room, so the place and the person stay the same.
6. If the clip fails or takes over 90 seconds, the stored clip of the same kind plays.

After the ending, Claude Opus 5.5 reviews the player's decisions.

## Why the engine decides, not the model

We first tried to let FastPAN2 predict accidents. In 12 clips of dangerous plans that did not name an accident, none showed one. In 2 clips that named it, both did. That is a small test, but it settled the design: FastPAN2 is the camera, and code is the judge.

## Clips

`pnpm library stills` makes one still per room. `pnpm library clips` makes the stored clips. Files that already exist are kept. Each clip uses Reactor credits.

## Develop

`pnpm test`, `pnpm typecheck`, `pnpm coverage`.

This is a game, not fire safety training. Follow your local fire service.
