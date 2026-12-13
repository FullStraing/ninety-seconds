import { Spinner } from './Waiting.tsx'

interface SmokeProps {
  readonly photo: string | null
  readonly isBusy?: boolean
}
/** The last picture of the place with smoke drifting over it, so a frame is never black or empty. */
export const Smoke = ({ photo, isBusy = false }: SmokeProps) => (
  <div className="smoke" style={photo ? { backgroundImage: `url("${photo}")` } : undefined}>
    <i aria-hidden="true" /><i aria-hidden="true" />
    {isBusy && <Spinner />}
  </div>
)

interface Props {
  readonly clip: { readonly url: string | null; readonly poster: string | null } | null
  readonly photo: string | null
  readonly label: string
  /** The film shows something that has not happened. */
  readonly isFuture: boolean
  /** Something else is in front of the film. */
  readonly isDim: boolean
}

/** The film fills the screen. Everything else lies on top of it. */
export const Stage = ({ clip, photo, label, isFuture, isDim }: Props) => (
  <figure className={`stage ${isFuture ? 'is-future' : ''} ${isDim ? 'is-dim' : ''}`}>
    {clip?.url
      ? <video key={clip.url} src={clip.url} poster={clip.poster ?? undefined} autoPlay muted playsInline aria-label={label} />
      : <Smoke photo={photo} />}
  </figure>
)
