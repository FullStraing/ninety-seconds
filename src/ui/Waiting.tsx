import { useEffect, useState } from 'react'
import { SAFETY_TIPS } from './tips.ts'

const TIP_MS = 6000

const shuffled = (tips: readonly string[]): readonly string[] =>
  tips.map((tip) => ({ tip, order: Math.random() })).sort((a, b) => a.order - b.order).map(({ tip }) => tip)

export const Spinner = () => <i className="spinner" aria-hidden="true" />

/** One piece of real safety advice at a time, in a new order every time. */
export function Tip() {
  const [tips] = useState(() => shuffled(SAFETY_TIPS))
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setIndex((old) => old + 1), TIP_MS)
    return () => clearInterval(timer)
  }, [])
  const tip = tips[index % tips.length]
  return <p className="tip" key={tip}><b>IN A REAL EMERGENCY</b>{tip}</p>
}

/** Shown over the picture while something is being made. */
export const Waiting = ({ title }: { readonly title: string }) => (
  <div className="waiting" role="status"><Spinner /><b>{title}</b><Tip /></div>
)
