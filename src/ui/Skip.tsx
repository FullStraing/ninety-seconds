import { useState } from 'react'

/** SKIP TO REPORT, on every screen of a game. The rules play the rest, and nothing is filmed. */
export function Skip({ onSkip }: { readonly onSkip: () => Promise<void> }) {
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready')
  const skip = () => {
    setState('busy')
    onSkip().catch(() => setState('failed'))
  }
  return (
    <button type="button" className="skip" onClick={skip} disabled={state === 'busy'}>
      <span>{state === 'failed' ? 'TRY AGAIN' : 'SKIP TO REPORT'}</span><svg viewBox="0 0 24 16" aria-hidden="true"><path d="M0 0l10 8L0 16zM10 0l10 8-10 8zM20 0h4v16h-4z" /></svg>
    </button>
  )
}
