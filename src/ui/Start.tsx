import { IS_WEB_EDITION } from './api.ts'

interface Props {
  readonly onStart: () => void
  readonly onCreate: () => void
  readonly onExample: (name: string) => void
  readonly error: string | null
}

/** Their stories were written in advance, and the page says so. Every clip is filmed while you play. */
const EXAMPLES = [{ name: 'kitchen', title: 'OFFICE KITCHEN' }, { name: 'yessf', title: 'THIS COWORKING' }] as const

export function Start({ onStart, onCreate, onExample, error }: Props) {
  return (
    <main className="start">
      <div className="start-copy">
        <h1>90<br />SECONDS</h1>
        <p className="lead">You wake up to smoke.<br />Before every decision, you can see its future.</p>
        <button type="button" className="primary" onClick={onStart} autoFocus>START</button>
        <p className="how">Propose an action. FastPAN2 shows what happens. Then you decide.</p>
        {!IS_WEB_EDITION && <>
          <button type="button" className="secondary create-link" onClick={onCreate}>BUILD A LEVEL FROM YOUR PHOTOS</button>
          <div className="examples">
            <h2>BUILT FROM PHOTOS</h2>
            {EXAMPLES.map(({ name, title }) => (
              <button type="button" key={name} onClick={() => onExample(name)}><img src={`/places/${name}/1.jpg`} alt="" /><b>{title}</b></button>
            ))}
            <p>Stories written in advance. FastPAN2 films every future live.</p>
          </div>
        </>}
        {IS_WEB_EDITION && <p className="edition">Web edition with clips FastPAN2 filmed in advance. In the live version it films every future as you play.</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <figure className="plate">
        <video src="/clips/intro.mp4" poster="/posters/intro.jpg" autoPlay muted loop playsInline aria-label="A person stands in a bedroom as smoke gathers under the ceiling" />
        <figcaption><span>BEDROOM</span><span>03:12:40</span></figcaption>
      </figure>
    </main>
  )
}
