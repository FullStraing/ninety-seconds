import { useEffect, useState } from 'react'
import { MAX_PHOTOS } from '../level/types.ts'
import { createLevel, getLevel } from './api.ts'
import type { LevelSummary } from './api.ts'
import { preparePhoto } from './photos.ts'
import type { Photo } from './photos.ts'
import { useStopwatch } from './useStopwatch.ts'

interface Props {
  readonly onReady: (level: LevelSummary) => void
  readonly onBack: () => void
}
const POLL_MS = 1000

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.')

async function untilReady(id: string, isCurrent: () => boolean): Promise<LevelSummary | null> {
  while (isCurrent()) {
    const level = await getLevel(id)
    if (level.state === 'ready') return level
    if (level.state === 'failed') throw new Error(level.error ?? 'The level could not be made.')
    await pause(POLL_MS)
  }
  return null
}

export function Create({ onReady, onBack }: Props) {
  const [photos, setPhotos] = useState<readonly Photo[]>([])
  const [idea, setIdea] = useState('')
  const [levelId, setLevelId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const waited = useStopwatch(busy)

  useEffect(() => {
    if (!levelId) return
    let current = true
    untilReady(levelId, () => current).then(
      (level) => { if (level && current) onReady(level) },
      (cause: unknown) => { if (current) { setError(messageOf(cause)); setBusy(false); setLevelId(null) } },
    )
    return () => { current = false }
  }, [levelId, onReady])

  async function add(files: readonly File[]) {
    setError(null)
    const results = await Promise.allSettled(files.slice(0, MAX_PHOTOS - photos.length).map(preparePhoto))
    const failed = results.find((result) => result.status === 'rejected')
    if (failed) setError(messageOf(failed.reason))
    else if (files.length > MAX_PHOTOS - photos.length) setError(`The game takes up to ${MAX_PHOTOS} photos. The rest were left out.`)
    setPhotos((old) => [...old, ...results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))].slice(0, MAX_PHOTOS))
  }

  async function build() {
    setError(null)
    setBusy(true)
    try {
      setLevelId((await createLevel(photos.map(({ base64 }) => base64), idea)).id)
    } catch (cause) {
      setError(messageOf(cause))
      setBusy(false)
    }
  }

  return (
    <main className="create">
      <h1>YOUR PLACE.<br />YOUR LEVEL.</h1>
      <p className="lead">Photograph the rooms around you. The story is written for them.</p>
      <label className={`drop ${busy ? 'is-off' : ''}`}>
        <input type="file" accept="image/*,.heic,.heif" multiple disabled={busy || photos.length >= MAX_PHOTOS} onChange={(event) => { void add([...(event.target.files ?? [])]); event.target.value = '' }} />
        <b>ADD PHOTOS</b>
        <span>{photos.length} of {MAX_PHOTOS}. Wide shots of different rooms, with nobody in them.</span>
      </label>
      {photos.length > 0 && (
        <ul className="photos">
          {photos.map(({ id, preview }, index) => (
            <li key={id}><img src={preview} alt={`Photo ${index + 1}`} /><button type="button" disabled={busy} aria-label={`Remove photo ${index + 1}`} onClick={() => setPhotos((old) => old.filter((photo) => photo.id !== id))}>REMOVE</button></li>
          ))}
        </ul>
      )}
      <label htmlFor="idea">STORY IDEA, IF YOU HAVE ONE</label>
      <input id="idea" className="idea" value={idea} maxLength={200} disabled={busy} autoComplete="off" placeholder="The power goes out and the doors lock" onChange={(event) => setIdea(event.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="create-actions">
        <button type="button" className="primary" disabled={busy || photos.length === 0} onClick={build}>{busy ? `WRITING YOUR LEVEL ${waited}s` : 'BUILD THE LEVEL'}</button>
        <button type="button" className="secondary" onClick={onBack}>BACK</button>
      </div>
      <p className="edition">Photos go to Claude, which writes the story, and to FastPAN2, which films it. This app does not save them.</p>
    </main>
  )
}
