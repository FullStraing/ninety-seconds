import type { CSSProperties } from 'react'
import { IS_WEB_EDITION } from './api.ts'
import { Digits } from './Digits.tsx'
import { useTick } from './useTick.ts'

interface Props {
  readonly onStart: () => void
  readonly onCreate: () => void
  readonly onExample: (name: string) => void
  readonly error: string | null
}

const SECONDS = 90
const EXAMPLES = [{ name: 'kitchen', title: 'OFFICE KITCHEN' }, { name: 'yessf', title: 'COWORKING' }] as const

export function Start({ onStart, onCreate, onExample, error }: Props) {
  const gone = useTick(1000) % (SECONDS + 1)
  const left = SECONDS - gone
  return (
    <main className="start" style={{ '--gone': gone / SECONDS } as CSSProperties}>
      <video className="backdrop" src="/clips/intro.mp4" poster="/posters/intro.jpg" autoPlay muted loop playsInline aria-hidden="true" />
      <div className="soot" aria-hidden="true"><i /><i /><i /></div>
      <div className="start-copy">
        <h1 aria-label="90 seconds"><Digits value={left} previous={gone === 0 ? left : left + 1} /><span aria-hidden="true">SECONDS</span></h1>
        <p className="lead">See the future before you choose.</p>
        <button type="button" className="primary is-big" onClick={onStart} autoFocus>START</button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      {!IS_WEB_EDITION && (
        <nav className="levels" aria-label="More levels">
          {EXAMPLES.map(({ name, title }) => (
            <button type="button" key={name} onClick={() => onExample(name)}><img src={`/places/${name}/1.jpg`} alt="" /><b>{title}</b></button>
          ))}
          <button type="button" className="is-own" onClick={onCreate}><i aria-hidden="true">+</i><b>YOUR PLACE</b></button>
        </nav>
      )}
    </main>
  )
}
