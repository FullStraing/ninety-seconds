import type { World } from '../engine/types.ts'

const PLACES: Record<World['location'], string> = {
  bedroom: 'BEDROOM', hallway: 'HALLWAY', bathroom: 'BATHROOM', kitchen_door: 'KITCHEN', window: 'WINDOW', balcony: 'BALCONY', outside: 'OUTSIDE',
}
export const LOW_OXYGEN = 30

export function Gauge({ label, value, max, unit, change }: { readonly change?: string | undefined; readonly label: string; readonly value: number; readonly max: number; readonly unit: string }) {
  const share = Math.max(0, Math.min(1, value / max))
  return (
    <div className={`gauge ${share < LOW_OXYGEN / 100 ? 'is-low' : ''}`}>
      <span className="label">{label}</span>
      <strong>{value}<small>{unit}</small></strong>
      <div className="bar" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}><i style={{ transform: `scaleX(${share})` }} /></div>
      {change !== undefined && <p className="change" aria-live="polite">{change}</p>}
    </div>
  )
}

interface Props {
  readonly world: World
  /** The state before the last turn. */
  readonly before: World
}

export function Hud({ world, before }: Props) {
  const { flags } = world
  const change = world.turn === 0 ? '' : `-${before.time_left_sec - world.time_left_sec}s · -${before.oxygen - world.oxygen}% O2`
  const carried = [flags.called_rescue && 'RESCUE CALLED', flags.wet_towel && 'WET TOWEL', flags.door_sealed && 'DOOR SEALED', flags.signaled && 'SIGNALED', flags.window_open && 'WINDOW OPEN'].filter(Boolean)
  return (
    <header className="hud">
      <Gauge label="TIME" value={world.time_left_sec} max={90} unit="s" />
      <Gauge label="OXYGEN" value={world.oxygen} max={100} unit="%" change={change} />
      <div className="gauge place">
        <span className="label">LOCATION</span>
        <strong>{PLACES[world.location]}</strong>
        <p>{carried.join(' / ')}</p>
      </div>
    </header>
  )
}
