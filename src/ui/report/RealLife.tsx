import { useState } from 'react'
import type { CSSProperties } from 'react'
import { ADVICE } from '../../report/advice.ts'
import { lessonsOf } from '../../report/model.ts'
import type { Report } from '../../report/model.ts'
import { Sign } from './Signs.tsx'

/** Minutes, from ready.gov/home-fires. */
const SPREAD = [{ at: 0.5, text: 'A small flame is a major fire' }, { at: 2, text: 'It can kill you' }, { at: 5, text: 'The whole home burns' }] as const
const YOURS = 1.5
const LONGEST = 5.6
const TONIGHT = ['Press the test button on your smoke alarm', 'Find two ways out of every room', 'Agree where to meet outside'] as const

export function RealLife({ report }: { readonly report: Report }) {
  const [done, setDone] = useState<readonly string[]>([])
  const toggle = (item: string) => setDone((old) => (old.includes(item) ? old.filter((other) => other !== item) : [...old, item]))
  return (
    <section className="real" aria-label="In real life">
      <h2>In real life</h2>
      <ul className="signs">
        {lessonsOf(report.steps).map(({ id, turn, isMistake }) => {
          const { kind, text, source, url } = ADVICE[id]
          return (
            <li key={id}>
              <Sign id={id} kind={kind} />
              <p>{text}</p>
              <small>{turn !== null && <em className={`badge is-${isMistake ? 'bad' : 'good'}`} aria-label={`Your move ${turn}`}>{turn}</em>}<a href={url} target="_blank" rel="noreferrer">{source}</a></small>
            </li>
          )
        })}
      </ul>
      {report.isSmoke && (
        <div className="facts">
          <figure className="room-heat">
            <svg viewBox="0 0 420 250" role="img" aria-label="In a burning room the air is 600 degrees Fahrenheit at eye level and 100 degrees at the floor">
              <defs><linearGradient id="heat" x2="0" y2="1"><stop offset="0" stopColor="#7c1406" /><stop offset=".42" stopColor="#d3341c" /><stop offset=".78" stopColor="#efa75a" /><stop offset="1" stopColor="#f3e7c9" /></linearGradient></defs>
              <rect width="420" height="250" fill="url(#heat)" />
              <g className="figure-ink"><circle cx="92" cy="68" r="19" /><path d="M92 92v76M92 168l-19 76M92 168l19 76M92 102l-25 52M92 102l25 52" /></g>
              <g className="figure-ink"><circle cx="314" cy="186" r="17" /><path d="M296 200 222 204 204 244M222 204l22 40M290 202l14 42" /></g>
              <text x="122" y="80">600°F</text><text x="338" y="236">100°F</text>
            </svg>
          </figure>
          <div className="spread" role="img" aria-label="Half a minute: a small flame is a major fire. Two minutes: it can kill you. Five minutes: the whole home burns. You had one and a half minutes.">
            <div className="spread-line">
              <i style={{ '--at': YOURS / LONGEST } as CSSProperties}><b>You had 1:30</b></i>
              {SPREAD.map(({ at, text }) => <span key={at} style={{ '--at': at / LONGEST } as CSSProperties}><b>{Math.floor(at)}:{at % 1 ? '30' : '00'}</b>{text}</span>)}
            </div>
          </div>
        </div>
      )}
      {report.isSmoke && <p className="source">Heat and times: <a href="https://www.ready.gov/home-fires" target="_blank" rel="noreferrer">Ready.gov</a></p>}
      <fieldset className="tonight">
        <legend>Tonight at home</legend>
        {TONIGHT.map((item) => <label key={item}><input type="checkbox" checked={done.includes(item)} onChange={() => toggle(item)} /><span>{item}</span></label>)}
      </fieldset>
    </section>
  )
}
