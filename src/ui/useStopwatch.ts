import { useEffect, useState } from 'react'

const TICK_MS = 250

/** Whole seconds since running became true. */
export function useStopwatch(running: boolean): number {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!running) return
    const started = Date.now()
    setSeconds(0)
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), TICK_MS)
    return () => clearInterval(timer)
  }, [running])
  return seconds
}
