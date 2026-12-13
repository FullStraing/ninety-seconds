import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { Digits } from './Digits.tsx'

export interface BriefingText {
  /** Short lines that light up one after another. */
  readonly lines: readonly string[]
  readonly goal: string
  readonly photo: string
}
interface Props extends BriefingText {
  readonly onDone: () => void
}

const LINE_MS = 2300
const SECONDS = 90

export const FIRE_BRIEFING: BriefingText = {
  lines: ['3:12 in the morning.', 'You wake up to smoke.', 'The way out is on fire.'],
  goal: 'Get out alive',
  photo: '/posters/intro.jpg',
}

/** The story in a few lines that light up in the dark, then the clock and the goal. */
export function Briefing({ lines, goal, photo, onDone }: Props) {
  const [step, setStep] = useState(0)
  const isReady = step >= lines.length
  useEffect(() => {
    if (isReady) return
    const timer = setTimeout(() => setStep((old) => old + 1), LINE_MS)
    return () => clearTimeout(timer)
  }, [step, isReady])
  useEffect(() => {
    if (isReady) return
    const skip = ({ key, repeat }: KeyboardEvent) => { if (!repeat && ['Enter', ' ', 'Escape'].includes(key)) setStep(lines.length) }
    window.addEventListener('keydown', skip)
    return () => window.removeEventListener('keydown', skip)
  }, [isReady, lines.length])

  return (
    <main className={`briefing ${isReady ? 'is-ready' : ''}`} style={{ '--light': Math.min(1, step / lines.length) } as CSSProperties}>
      <img className="backdrop" src={photo} alt="" />
      <div className="soot" aria-hidden="true"><i /><i /><i /></div>
      {isReady
        ? (
          <div className="briefing-end">
            <p className="briefing-clock" aria-label="90 seconds"><Digits value={SECONDS} previous={0} /></p>
            <p className="briefing-goal">{goal.replace(/\.$/, '')}</p>
            <button type="button" className="primary is-big" onClick={onDone} autoFocus>BEGIN</button>
          </div>
        )
        : <>
          <p className="briefing-line" key={step} aria-live="polite">{lines[step]}</p>
          <button type="button" className="quiet briefing-skip" onClick={() => setStep(lines.length)}>SKIP</button>
        </>}
    </main>
  )
}
