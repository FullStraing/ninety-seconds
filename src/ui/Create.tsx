import { useEffect, useState } from 'react'
import { MAX_PHOTOS } from '../level/types.ts'
import { createLevel, getLevel } from './api.ts'
import type { LevelSummary } from './api.ts'
import { preparePhoto } from './photos.ts'
import type { Photo } from './photos.ts'
import { useTick } from './useTick.ts'
import { Waiting } from './Waiting.tsx'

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

  if (busy) return <Making photos={photos} onCancel={onBack} />
  return (
    <main className="create">
      <h1>YOUR PLACE</h1>
      <p className="lead">Photograph it. Then get out of it.</p>
      <ul className="photos">
        {photos.map(({ id, preview }, index) => (
          <li key={id}><img src={preview} alt={`Photo ${index + 1}`} /><button type="button" className="icon" aria-label={`Remove photo ${index + 1}`} onClick={() => setPhotos((old) => old.filter((photo) => photo.id !== id))}>×</button></li>
        ))}
        {photos.length < MAX_PHOTOS && (
          <li className="is-add">
            <label>
              <input type="file" accept="image/*,.heic,.heif" multiple onChange={(event) => { void add([...(event.target.files ?? [])]); event.target.value = '' }} />
              <i aria-hidden="true">+</i><b>ADD PHOTOS</b><span>Empty rooms, up to {MAX_PHOTOS}</span>
            </label>
          </li>
        )}
      </ul>
      <input className="idea" value={idea} maxLength={200} autoComplete="off" aria-label="Story idea, optional" placeholder="What goes wrong? Leave it empty for a surprise." onChange={(event) => setIdea(event.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="primary is-big" disabled={photos.length === 0} onClick={build}>BUILD THE LEVEL</button>
        <button type="button" className="secondary" onClick={onBack}>BACK</button>
      </div>
      <small>Photos are sent to Claude and FastPAN2. This app does not save them.</small>
    </main>
  )
}

const PHOTO_MS = 4000
/** The player's photos pass by while the story is written. */
function Making({ photos, onCancel }: { readonly photos: readonly Photo[]; readonly onCancel: () => void }) {
  const shown = useTick(PHOTO_MS) % photos.length
  return (
    <main className="making">
      {photos.map(({ id, preview }, index) => <img key={id} className={`backdrop ${index === shown ? 'is-shown' : ''}`} src={preview} alt="" />)}
      <div className="soot" aria-hidden="true"><i /><i /><i /></div>
      <Waiting title="Writing your story" />
      <button type="button" className="quiet" onClick={onCancel}>CANCEL</button>
    </main>
  )
}
