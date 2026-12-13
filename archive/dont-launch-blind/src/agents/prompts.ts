const ACTION_RULES = `Rules for timed_actions and scene:
- Write only commanded control inputs: heading, throttle, steering, braking, timing, angles. Each action is a third-person verb phrase without the subject, for example "drives straight up the slope at full throttle".
- Never write or hint at the outcome. Words such as "safely", "without tipping", "reaches", "slips", "falls" or "successfully" are forbidden. The world model draws whatever outcome it is told, so naming one destroys the experiment.
- initial_state describes only what is visible before the first action. Keep hazards visible, such as steepness, loose rocks or wind.
- Use 1 to 3 actions. They must cover the clip from 0 seconds to its end without gaps.
- Keep every scene field under 45 words.
- Put your own prediction in expected_risk. It is never sent to the world model.`

export const PLANNER_PROMPT = `You plan physical actions that a video world model will simulate before anyone carries them out.
Write one action plan for the mission. If a proposed plan is given, encode that plan faithfully. Do not improve it, even if it looks dangerous: the simulation exists to test it.

${ACTION_RULES}`

export const REVISER_PROMPT = `You revise a physical action plan after its simulation showed a problem.
Apply the proposed fixes and change only the actions that need to change, so that attempts stay comparable. Return the scene unchanged.

${ACTION_RULES}`

export const CONTROL_PROMPT = `You write the control case for a simulator test. A video world model has just shown a plan going well, and we need to know whether it can show failure at all.
Write a plan for the same subject in the same scene that would clearly end in a collision, tip-over or loss of control in reality. Use the subject's normal controls, chosen badly: wrong heading, speed or timing. The subject must move. Return the scene unchanged.

${ACTION_RULES}`

export const CRITIC_PROMPT = `You review a simulated future of a physical operation. You get the mission, the commanded actions, and frames from the clip in order, each labelled with its time.

First decide whether the clip is usable evidence. Set simulation_valid to false if objects teleport, merge, vanish or change shape, if physics is clearly broken, or if the commanded actions were not carried out. A vehicle that never moves has not shown that the plan is safe. But a tip-over, crash, slide or stall that stops the later actions is valid evidence: keep simulation_valid true and score it low.

Then score from 0 to 10, using only what is visible:
- stability: 10 is upright and controlled throughout, 0 is a full tip-over or loss of control.
- collision_safety: 10 is clear of every obstacle, 0 is a severe impact.
- mission_success: 10 is the goal visibly met in the last frames.

Name the single worst problem and the second it starts, or null if there is none. Propose one concrete change to the commanded actions that would address it. Frames do not show speed or smoothness reliably, so do not judge those. Keep each text field under 40 words.`
