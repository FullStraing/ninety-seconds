# Submission kit

Due 5:00 PM sharp. Aim for 4:45. Replace everything in [brackets] with real results. Never use clips from the offline demo.

## Checklist

- [ ] Project description
- [ ] Pitch deck link, open to anyone with the link
- [ ] Demo video link, checked in a private window
- [ ] Public post on X or LinkedIn tagging IFM (X: @IFM_AI). Required for prizes
- [ ] Google Form sent

## Project description

AI agents write a plan and execute it. In the physical world, the first mistake can be the last. Don't Launch Blind lets an agent rehearse first. It turns a plan into timed actions, simulates them in FastPAN2 with several seeds, and has a critic look for the failure. The agent then fixes the plan and simulates again, or aborts.

World models tend to show whatever the prompt asks for, so our prompts never name an outcome. They contain only the scene and the commands. Clips with broken physics do not count as proof of safety. And we test the simulator itself: an approval counts only if it has shown a crash in the same scene. If a deliberately bad plan also looks fine, we refuse to approve. Every plan, prompt, clip and score is saved in a ledger, and a person makes the final call.

Result: in [M] of [N] runs, the first plan did not pass simulation. [K] plans were fixed and [A] were aborted.

## First post (12:00, with the first real clip)

Day 1 of 1 at the @IFM_AI PAN 2 hackathon.

Can a world model predict a crash if you never mention one?

[X] of 6 clips so far. Results at 4 PM.

## Second post (16:00, with the before/after video)

We told an AI agent to drive a rover straight up a cliff.

It said: let me simulate that first.

Left: its first plan in FastPAN2. Right: the plan it came back with.

The prompt never said the rover would tip over. And if the simulator can't show a crash, we don't trust its OK.

Built today with @IFM_AI PAN 2.

[Use this only if the clips really show it.]

## One sentence to repeat

It rehearses a robot's plan in a world model, and only trusts the OK if the model has shown it can fail.

## Demo video, 90 seconds

1. 0:00 The failed clip, full screen. "This rover never left the garage."
2. 0:10 The problem: agents act before they can see the consequences.
3. 0:20 Press "Rehearse the plan". Show attempt 1, its scores, and the second where it fails.
4. 0:45 Attempt 2 beside attempt 1: what changed in the plan and in the result.
5. 1:05 Open "Exact prompt sent to the simulator". "We never tell the model what should happen."
6. 1:15 The control check: a deliberately bad plan has to fail, or nothing is approved.
7. 1:25 The real numbers from the ledger.

## Deck, 6 slides

1. Before and after clips, with one sentence.
2. Problem: who loses what when a plan fails. Name one user.
3. The loop: plan, simulate, criticise, fix or abort.
4. How we know it works: no outcome in the prompt, the control check, and our own labels against the critic's.
5. Results from the ledger, including where the simulator was wrong.
6. Limits and next step.

## Likely questions

**PAN 2's blog already shows an agent that plans, simulates and retries. What is new?**
That agent retries until the task works. Ours asks whether the simulation deserves trust. A deliberately bad plan has to fail in the same scene, or we approve nothing. IFM says this kind of failure has not been measured yet.

**Did the plan get safer, or did you just change the prompt?**
Prompts contain only the scene and the commands. The scene and seeds stay the same, and we start every clip from the same image. The exact prompts are in the ledger.

**How do you know the critic is right?**
We labelled [Y] clips by hand before seeing its scores. It agreed on [X].

**Would you trust this with a real rover?**
Not alone. PAN 2's model card asks for human review of safety-critical decisions. This finds bad plans early. It does not certify good ones.
