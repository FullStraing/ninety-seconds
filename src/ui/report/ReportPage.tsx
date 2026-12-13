import { useEffect } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { Report } from '../../report/model.ts'
import { AirGraph } from './AirGraph.tsx'
import { RealLife } from './RealLife.tsx'

interface Props {
  readonly report: Report
  /** The plan of the place with the way the player took. */
  readonly plan: ReactNode
  readonly onAgain: () => void
  readonly onHome: () => void
}

const VERDICTS = { good: 'Good move', risky: 'Costly move', bad: 'Mistake' } as const

/** The report as the evacuation plan on a wall: a coloured band, a plan with the way taken, pictures, a graph and signs. */
export function ReportPage({ report, plan, onAgain, onHome }: Props) {
  const { isWon, stamp, score, parts, steps, best, gauge } = report
  const last = steps.at(-1)?.after
  const hasAuto = steps.some(({ isAuto }) => isAuto)
  useEffect(() => { window.scrollTo(0, 0) }, [])
  return (
    <main className={`report ${isWon ? 'is-won' : 'is-lost'}`}>
      <header>
        <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="61" cy="15" r="9" /><path d="M57 28 40 52 52 68 46 92M42 52 30 70 10 72M55 30 34 34 26 48M58 32 68 48 84 46" /></svg>
        <h1>{stamp}</h1>
        <p className="report-score" aria-label={`Score ${score} of 100`}>{score}<small>/100</small></p>
      </header>
      <ul className="score-bar" aria-label="How the score adds up">
        {parts.map(({ label, points, max }) => <li key={label} style={{ '--max': max, '--share': points / max } as CSSProperties}><i aria-hidden="true" /><b>{points}<small>/{max}</small></b><span>{label}</span></li>)}
      </ul>
      <section className="report-top">
        <div className="report-plan">{plan}</div>
        <div className="report-air">
          <h2>{last ? `${last.gauge}% ${gauge.toLowerCase()}, ${last.time} s left` : gauge}</h2>
          <AirGraph report={report} />
        </div>
      </section>
      <section aria-label="Your moves">
        <ol className="moves-made">
          {steps.map(({ turn, input, line, verdict, before, after, isAuto, picture }) => (
            <li key={turn} className={`is-${verdict}`}>
              <figure><img src={picture} alt="" /><em className={`badge is-${verdict}`}>{turn}</em>{isAuto && <small>AUTO</small>}</figure>
              <h3>{input}</h3>
              {verdict !== 'good' && <p>{line}</p>}
              <footer><b>{VERDICTS[verdict]}</b><span>-{before.time - after.time} s</span><span>-{before.gauge - after.gauge}% {gauge.toLowerCase()}</span></footer>
            </li>
          ))}
        </ol>
        {hasAuto && <p className="source">AUTO: played by the game after SKIP.</p>}
      </section>
      {best.length > 0 && (
        <section className="compare" aria-label="Your way and the shortest way">
          <h2>{best.length < steps.length || !isWon ? 'The short way out' : 'Nobody does it in fewer moves'}</h2>
          <div><b>You</b><ol>{steps.map(({ turn, input, verdict }) => <li key={turn} className={`is-${verdict}`}>{input}</li>)}</ol></div>
          <div><b>Best</b><ol>{best.map((move) => <li key={move} className="is-good">{move}</li>)}</ol></div>
        </section>
      )}
      <RealLife report={report} />
      <footer className="report-end">
        <button type="button" className="primary" onClick={onAgain}>PLAY AGAIN</button>
        <button type="button" className="secondary" onClick={onHome}>LEVELS</button>
        <small>A game, not safety training.</small>
      </footer>
    </main>
  )
}
