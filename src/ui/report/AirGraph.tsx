import { useState } from 'react'
import type { CSSProperties } from 'react'
import { costliestOf, curveOf, FULL_GAUGE } from '../../report/model.ts'
import type { Level, Report } from '../../report/model.ts'

const WIDTH = 1000
const HEIGHT = 260
const LOW = 30
const TICK = 15

interface Shown extends Level {
  readonly title: string
  readonly note: string
}

/** What was left, second by second. Dashed lines are futures that were seen and never happened. */
export function AirGraph({ report }: { readonly report: Report }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const { steps, unlived, maxTime, gauge } = report
  const x = (time: number): number => ((maxTime - time) / maxTime) * WIDTH
  const y = (value: number): number => ((FULL_GAUGE - value) / FULL_GAUGE) * HEIGHT
  const curve = curveOf(report).map(({ time, gauge: value }) => `${x(time)} ${y(value)}`)
  const end = steps.at(-1)?.after ?? { time: maxTime, gauge: FULL_GAUGE }
  const worst = costliestOf(steps)
  const at = ({ time, gauge: value }: Level): CSSProperties => ({ left: `${(x(time) / WIDTH) * 100}%`, top: `${(y(value) / HEIGHT) * 100}%` })
  const point = (key: string, className: string, level: Level, title: string, label: string) => {
    const note = `${level.gauge}% left, ${level.time} s on the clock`
    const show = () => setShown({ ...level, title, note })
    return <button type="button" key={key} className={`dot ${className}`} style={at(level)} aria-label={`${title}: ${note}`} onMouseEnter={show} onMouseLeave={() => setShown(null)} onFocus={show} onBlur={() => setShown(null)}><span>{label}</span></button>
  }
  return (
    <figure className="graph">
      <div className="graph-plot">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <rect y={y(LOW)} width={WIDTH} height={HEIGHT - y(LOW)} className="graph-low" />
          {Array.from({ length: maxTime / TICK - 1 }, (_, index) => <path key={index} d={`M${x((index + 1) * TICK)} 0V${HEIGHT}`} className="graph-grid" />)}
          {worst && <rect x={x(worst.before.time)} width={x(worst.after.time) - x(worst.before.time)} height={HEIGHT} className="graph-worst" />}
          <path d={`M${curve.join('L')}L${x(end.time)} ${HEIGHT}L0 ${HEIGHT}z`} className="graph-area" />
          {unlived.map(({ from, after, input }, index) => <path key={`${input}-${index}`} d={`M${x(from.time)} ${y(from.gauge)}L${x(after.time)} ${y(after.gauge)}`} className="graph-ghost" />)}
          <path d={`M${curve.join('L')}`} className="graph-line" />
        </svg>
        {worst && <p className="graph-note" style={{ left: `${((x(worst.before.time) + x(worst.after.time)) / 2 / WIDTH) * 100}%` }}>-{worst.before.gauge - worst.after.gauge}%</p>}
        {unlived.map(({ after, input, isBad }, index) => point(`ghost-${index}`, 'is-ghost', after, input, isBad ? '×' : ''))}
        {steps.map(({ turn, after, input, verdict }) => point(String(turn), `is-${verdict}`, after, input, String(turn)))}
        {shown && <p className={`graph-tip ${shown.time < maxTime / 3 ? 'is-left' : ''}`} style={at(shown)} role="status"><b>{shown.title}</b>{shown.note}</p>}
      </div>
      <div className="graph-axis" aria-hidden="true">{[90, 60, 30, 0].map((time) => <span key={time}>{time === 0 ? '0 s' : time}</span>)}</div>
      <figcaption><span className="key-line">{gauge}</span>{unlived.length > 0 && <span className="key-ghost">Seen, never happened</span>}</figcaption>
    </figure>
  )
}
