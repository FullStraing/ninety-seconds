import { useEffect, useState } from 'react'

/** Counts up by one every given number of milliseconds. */
export function useTick(ms: number): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((old) => old + 1), ms)
    return () => clearInterval(timer)
  }, [ms])
  return tick
}
