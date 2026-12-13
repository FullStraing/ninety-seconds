import type { ReportStep } from '../../report/model.ts'

interface Props {
  readonly steps: readonly ReportStep[]
  readonly start: string
  readonly places: Readonly<Record<string, string>>
  readonly photoOf: (place: string) => string
}
/** The way through the player's own photos: places in the order they were reached, and those never reached. */
export function PlaceRoute({ steps, start, places, photoOf }: Props) {
  const reached = [...new Set([start, ...steps.map(({ place }) => place)])]
  const ordered = [...reached, ...Object.keys(places).filter((place) => !reached.includes(place))]
  return (
    <ol className={`places is-${ordered.length}`} aria-label="Your way">
      {ordered.map((place) => (
        <li key={place} className={reached.includes(place) ? '' : 'is-missed'}>
          <img src={photoOf(place)} alt="" />
          <b>{places[place]}</b>
          {place === start && <i className="danger-mark" role="img" aria-label="The danger started here"><svg viewBox="0 0 40 36"><path d="M20 1 39 35H1z" /><path d="M20 12v11M20 26v4" /></svg></i>}
          <span className="badges">{steps.filter((step) => step.place === place).map(({ turn, verdict }) => <em key={turn} className={`badge is-${verdict}`}>{turn}</em>)}</span>
        </li>
      ))}
    </ol>
  )
}
