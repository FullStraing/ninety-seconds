import { SPOTS, walk } from '../../report/plan.ts'
import type { Point } from '../../report/plan.ts'
import type { ReportStep } from '../../report/model.ts'
import type { Location } from '../../engine/types.ts'

const GAP = 34
const PER_ROW = 3
const START: Location = 'bedroom'
const path = (points: readonly Point[]): string => points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`).join('')

/** The plan on the wall of every hotel room, with the way the player really took. */
export function FirePlan({ steps }: { readonly steps: readonly ReportStep[] }) {
  const places = steps.map(({ place }) => place as Location)
  const walks = places.map((place, index) => walk(places[index - 1] ?? START, place))
  /** Several moves in one room stand side by side under the spot. */
  const badge = (index: number): Point => {
    const place = places[index] ?? START
    const order = places.slice(0, index).filter((other) => other === place).length
    const count = Math.min(PER_ROW, places.filter((other) => other === place).length)
    const spot = SPOTS[place]
    return { x: spot.x + ((order % PER_ROW) - (count - 1) / 2) * GAP, y: spot.y + Math.floor(order / PER_ROW) * GAP }
  }
  return (
    <svg className="plan" viewBox="0 0 770 366" role="img" aria-label={`Your way through the apartment: ${places.join(', ').replaceAll('_', ' ')}`}>
      <defs>
        <pattern id="flames" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" className="plan-fire" /></pattern>
      </defs>
      <path d="M14 14H576V350H14z" className="plan-floor" />
      <path d="M14 14H170V230H140V350H14z" fill="url(#flames)" />
      <path d="M576 60H666V180H576" className="plan-rail" />
      <path d="M170 14V230M340 14V230M14 230H70M120 230H232M278 230H362M408 230H576M14 350H576V156M576 84V14H14V262M14 322V350" className="plan-wall" />
      <path d="M576 84v72" className="plan-glass" />
      <path d="M362 230v-40a44 44 0 0 1 44 40M232 230v-40a44 44 0 0 1 44 40" className="plan-door" />
      <path d="M352 24h62v26h-62zM352 50h62v62h-62z" className="plan-thing" />
      <path d="M196 26h44v22h-44zM296 26h34v64h-34z" className="plan-thing" />
      <g className="plan-name">
        <text x="30" y="60">KITCHEN</text><text x="184" y="74">BATH</text><text x="430" y="40">BEDROOM</text><text x="470" y="338">HALLWAY</text><text x="588" y="78">BALCONY</text>
        <text x="26" y="296">FRONT DOOR</text>
      </g>
      {places.includes('outside') && <path d="M684 120V346M706 120V346M684 146h22M684 172h22M684 198h22M684 224h22M684 276h22M684 302h22M684 328h22" className="plan-ladder" />}
      <path d={path(walks.flat())} pathLength="1" className="plan-route" />
      <g className="plan-start"><circle cx={SPOTS.bedroom.x} cy={176} r="9" /><text x={SPOTS.bedroom.x + 16} y={183}>YOU WERE HERE</text></g>
      <path d={`M${SPOTS.bedroom.x} 167V${SPOTS.bedroom.y}`} className="plan-route" pathLength="1" />
      {steps.map(({ turn, verdict }, index) => {
        const { x, y } = badge(index)
        return <g key={turn} className={`plan-step is-${verdict}`}><circle cx={x} cy={y} r="15" /><text x={x} y={y + 6}>{turn}</text></g>
      })}
    </svg>
  )
}
