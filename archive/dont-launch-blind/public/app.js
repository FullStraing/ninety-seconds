import { api, el } from './dom.js'
import { renderAttempts, renderLedger, renderVerdict } from './render.js'

const $ = (id) => document.getElementById(id)
const CUSTOM = 'custom'
const POLL_MS = 1000
let config
let watching = 0

async function refreshLedger() {
  renderLedger($('runs'), $('stats'), await api('/api/runs'), watch)
}

/** Follows one run until it ends. A newer call replaces the older one. */
async function watch(id) {
  const ticket = ++watching
  for (;;) {
    const run = await api(`/api/runs/${id}`)
    if (ticket !== watching) return
    renderVerdict($('verdict'), run)
    renderAttempts($('attempts'), run, config.settings.threshold)
    if (run.status !== 'running') break
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  await refreshLedger()
}

function fillMission() {
  const scenario = config.scenarios.find(({ scenarioId }) => scenarioId === $('scenario').value)
  for (const field of ['goal', 'scene', 'proposedPlan']) $(field).value = scenario?.[field] ?? ''
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('Could not read the image'))
    reader.readAsDataURL(file)
  })
}

async function start(event) {
  event.preventDefault()
  $('formError').textContent = ''
  $('start').disabled = true
  try {
    const file = $('image').files[0]
    const scenarioId = $('scenario').value
    const { id } = await api('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenarioId: scenarioId === CUSTOM ? null : scenarioId,
        goal: $('goal').value,
        scene: $('scene').value,
        proposedPlan: $('proposedPlan').value,
        imageBase64: file ? await readImage(file) : null,
      }),
    })
    await watch(id)
  } catch (error) {
    $('formError').textContent = error.message
  } finally {
    $('start').disabled = false
  }
}

function showMode({ simulator, agents, settings }) {
  const offline = simulator === 'mock' || agents === 'mock'
  $('mode').classList.toggle('offline', offline)
  const parts = [simulator === 'mock' ? 'cartoon clips, not PAN 2' : simulator, agents === 'mock' ? 'scripted agents' : agents]
  $('mode').textContent = `${offline ? 'Offline demo: ' : ''}${parts.join(', ')}. ${settings.seedsPerPlan} simulations per plan.`
}

async function init() {
  config = await api('/api/config')
  showMode(config)
  $('scenario').append(...config.scenarios.map(({ scenarioId, title }) => el('option', { value: scenarioId }, title)), el('option', { value: CUSTOM }, 'Custom mission'))
  $('scenario').addEventListener('change', fillMission)
  $('mission').addEventListener('submit', start)
  fillMission()
  await refreshLedger()
}

init().catch((error) => { $('formError').textContent = `Could not load the app: ${error.message}` })
