import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Run } from './domain/schemas.ts'

const RUN_ID = /^[0-9a-z-]{8,64}$/

export interface RunStore {
  save(run: Run): Promise<void>
  get(id: string): Promise<Run | null>
  list(): Promise<readonly Run[]>
  saveClip(runId: string, name: string, video: Uint8Array): Promise<string>
  clipPath(runId: string, name: string): string | null
}

export function createRunStore(root: string): RunStore {
  const live = new Map<string, Run>()
  const queues = new Map<string, Promise<void>>()
  const folder = (id: string): string => join(root, id)

  async function write(run: Run): Promise<void> {
    await mkdir(folder(run.id), { recursive: true })
    const temporary = join(folder(run.id), 'run.json.tmp')
    await writeFile(temporary, JSON.stringify(run, null, 2))
    await rename(temporary, join(folder(run.id), 'run.json'))
  }

  async function load(id: string): Promise<Run | null> {
    const current = live.get(id)
    if (current) return current
    if (!RUN_ID.test(id)) return null
    const text = await readFile(join(folder(id), 'run.json'), 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (text === null) return null
    const run = JSON.parse(text) as Run
    // Not live in this process, so the server stopped in the middle of it.
    return run.status === 'running' ? { ...run, status: 'failed', stage: 'Stopped', error: 'The server restarted during this run' } : run
  }

  return {
    save(run) {
      live.set(run.id, run)
      const next = (queues.get(run.id) ?? Promise.resolve()).then(() => write(run))
      queues.set(run.id, next.catch(() => undefined))
      return next
    },
    get: load,
    async list() {
      await mkdir(root, { recursive: true })
      const ids = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map(({ name }) => name)
      const runs = await Promise.all(ids.map(load))
      return runs.filter((run): run is Run => run !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async saveClip(runId, name, video) {
      await mkdir(folder(runId), { recursive: true })
      const path = join(folder(runId), name)
      await writeFile(path, video)
      return path
    },
    clipPath: (runId, name) => (RUN_ID.test(runId) && /^attempt-\d+-seed-\d+\.mp4$/.test(name) ? join(folder(runId), name) : null),
  }
}
