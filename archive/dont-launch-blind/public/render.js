import { el } from './dom.js'

const HEADLINES = { APPROVE: 'Approved in simulation', ABORT: 'Abort', INCONCLUSIVE: 'Not verified' }
const CONTROL_LABELS = { APPROVE: 'SIMULATOR PASSED', INCONCLUSIVE: 'SIMULATOR FAILED' }
const SCORES = [['stability', 'Stability'], ['collision_safety', 'Collision safety'], ['mission_success', 'Mission success']]
const videos = new Map()

function videoFor(src) {
  const known = videos.get(src)
  if (known) return known
  const video = el('video', { src, muted: true, loop: true, autoplay: true, playsInline: true, controls: true })
  videos.set(src, video)
  return video
}

function scoreList(critique, threshold) {
  return el('dl', { className: 'scores' }, ...SCORES.map(([key, label]) =>
    el('div', {}, el('dt', {}, label), el('meter', { min: 0, max: 10, low: threshold, high: threshold, optimum: 10, value: critique[key] }), el('dd', {}, String(critique[key])))))
}

function critiqueView(critique, video, threshold) {
  if (!critique.simulation_valid) return [el('p', { className: 'INCONCLUSIVE' }, 'Unusable simulation'), el('p', {}, critique.validity_note)]
  const jump = critique.problem_time_s === null ? null : el('button', {
    type: 'button',
    className: 'link',
    onclick: () => { video.pause(); video.currentTime = critique.problem_time_s },
  }, `Show second ${critique.problem_time_s}`)
  return [scoreList(critique, threshold), el('p', {}, critique.problem, ' ', jump), el('p', { className: 'note' }, `Suggested fix: ${critique.fix}`)]
}

function rolloutView(runId, rollout, threshold) {
  const video = rollout.clip ? videoFor(`/api/runs/${runId}/clips/${rollout.clip}`) : null
  const waiting = rollout.status === 'failed' ? 'No clip' : 'Simulating…'
  return el('div', { className: 'rollout' },
    video ?? el('div', { className: 'pending' }, waiting),
    el('p', { className: 'num' }, `Seed ${rollout.seed}`),
    rollout.status === 'reviewing' ? el('p', { className: 'note' }, 'Critic is watching the frames…') : null,
    rollout.error ? el('p', { className: 'error' }, rollout.error) : null,
    ...(rollout.critique && video ? critiqueView(rollout.critique, video, threshold) : []))
}

function attemptView(run, iteration, threshold) {
  const { plan, verdict } = iteration
  const isControl = iteration.kind === 'control'
  const title = isControl ? `Control check, deliberately bad plan: ${plan.summary}` : `Attempt ${iteration.index}: ${plan.summary}`
  const label = isControl ? CONTROL_LABELS[verdict?.decision] : verdict?.decision
  return el('article', { className: isControl ? 'attempt control' : 'attempt' },
    el('header', {}, el('h3', {}, title), verdict ? el('b', { className: verdict.decision }, label) : null),
    el('ul', { className: 'actions' }, ...plan.timed_actions.map((step) => el('li', {}, el('span', {}, `${step.start}–${step.end}s `), step.action))),
    verdict ? el('p', { className: 'note' }, verdict.reason) : null,
    iteration.outcomeWords.length > 0 ? el('p', { className: 'error' }, `The prompt hints at an outcome: ${iteration.outcomeWords.join(', ')}`) : null,
    ...iteration.rollouts.map((rollout) => rolloutView(run.id, rollout, threshold)),
    el('details', {}, el('summary', {}, 'Exact prompt sent to the simulator'), el('pre', {}, iteration.prompt)))
}

/** Redraws only the attempts that changed, so finished videos keep playing. */
export function renderAttempts(container, run, threshold) {
  if (container.dataset.run !== run.id) {
    container.replaceChildren()
    container.dataset.run = run.id
  }
  run.iterations.forEach((iteration, position) => {
    const version = JSON.stringify(iteration)
    const current = container.children[position]
    if (current?.version === version) return
    const next = Object.assign(attemptView(run, iteration, threshold), { version })
    if (current) current.replaceWith(next)
    else container.append(next)
    for (const video of next.querySelectorAll('video')) video.play().catch(() => undefined)
  })
}

export function renderVerdict(container, run) {
  const last = run.iterations.at(-1)?.verdict
  const [headline, tone, detail] = run.status === 'running'
    ? [run.stage, 'running', run.mission.goal]
    : run.status === 'failed'
      ? ['Run stopped', 'failed', run.error]
      : [HEADLINES[run.decision] ?? run.decision, run.decision, `${last?.reason ?? ''} A person makes the final call.`]
  container.replaceChildren(el('strong', { className: tone }, headline), el('p', {}, detail))
}

const firstDecision = (run) => run.iterations[0]?.verdict?.decision ?? '–'

export function renderLedger(body, stats, runs, onOpen) {
  body.replaceChildren(...runs.map((run) => el('tr', {},
    el('td', { className: 'num' }, new Date(run.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
    el('td', {}, run.mission.title),
    el('td', { className: firstDecision(run) }, firstDecision(run)),
    el('td', { className: 'num' }, String(run.iterations.length)),
    el('td', { className: run.decision ?? run.status }, run.decision ?? run.status),
    el('td', {}, run.simulator === 'mock' ? 'Offline demo' : run.simulator),
    el('td', {}, el('button', { type: 'button', className: 'link', onclick: () => onOpen(run.id) }, 'Open')))))
  const real = runs.filter((run) => run.simulator !== 'mock' && run.agents !== 'mock' && run.status === 'done')
  const caught = real.filter((run) => firstDecision(run) === 'REVISE' || (run.iterations.length === 1 && run.decision === 'ABORT'))
  stats.textContent = real.length === 0
    ? 'No real simulations yet. Offline demo runs are not counted.'
    : `In ${caught.length} of ${real.length} real runs, the first plan did not pass simulation.`
}
