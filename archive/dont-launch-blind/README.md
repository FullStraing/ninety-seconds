# Don't Launch Blind

An agent rehearses a physical plan in FastPAN2 before anyone carries it out. It simulates the plan, a critic finds the failure, the agent fixes the plan and simulates again. If no plan passes, it aborts. A person makes the final call.

## Run

Needs Node 24+, pnpm and ffmpeg.

```bash
pnpm install
pnpm start
```

Open http://localhost:4173. Without keys the app runs an offline demo with cartoon clips and scripted agents. These are placeholders, not PAN 2 output.

To go live, copy `.env.example` to `.env`, set `REACTOR_API_KEY` and `ANTHROPIC_API_KEY`, and restart. For personal use on your own machine you can set `AGENTS=subscription` instead of the Claude key: the agents then run through your own Claude Code sign-in and count against your plan's limits.

## First test with a real key

```bash
pnpm smoke 1000-1005 --plan risky
```

This makes six real clips of a dangerous rover plan whose prompt does not say that anything goes wrong. Clips and their first frames land in `data/smoke`. Options: `--scene rover|rocket`, `--plan risky|gentle|named`, `--image photo.jpg`. Each clip costs credits. How to read the result: [WORKFLOW.md](WORKFLOW.md).

## How it works

1. **Planner** (Claude) turns the mission into timed control inputs.
2. **Prompt builder** (code) writes PAN 2's structured caption from the scene and those inputs. A plan that names an outcome, such as "safely" or "tips over", is sent back and never simulated.
3. **FastPAN2** simulates the plan with several seeds.
4. **Critic** (Claude) watches 10 frames per clip. It first decides whether the clip is usable, then scores it.
5. **Verifier** (code) judges by the worst usable clip. Broken clips never count as proof of safety.
6. **Reviser** (Claude) changes only the actions. Scene and seeds stay the same between attempts. Upload a starting image to keep the first frame the same in every clip too.
7. **Control check**: an approval counts only if the simulator has shown a crash in this scene. If no attempt crashed, the app simulates a deliberately bad plan. If that looks fine too, the result is "Not verified".

Each run is saved in `data/runs/<id>/` with its plans, exact prompts, clips, scores and verdicts. Identical clips are reused from `data/clips/`, so repeating them costs no credits.

## Limits

- PAN 2's authors have not measured how well it simulates plans that should fail, and say its output is not evidence of what will happen.
- Our word filter is a list. It catches common outcome words, not every hint.
- A critic that sees still frames cannot judge speed or smoothness.

## Develop

```bash
pnpm test
pnpm typecheck
```
