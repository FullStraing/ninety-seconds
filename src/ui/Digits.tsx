interface Props {
  readonly value: number
  /** The number shown before this one. Only the digits that differ fall. */
  readonly previous: number
}
const split = (value: number): readonly string[] => [...String(value).padStart(2, '0')]

/** A big number whose digits fall into place as it changes. */
export function Digits({ value, previous }: Props) {
  const before = split(previous)
  return (
    <span className="digits" aria-hidden="true">
      {split(value).map((digit, index) => {
        const old = before[index]
        const isNew = old !== digit
        return (
          <span className="digit" key={index}>
            {isNew && <i key={`out-${value}`} className="is-out">{old}</i>}
            <i key={isNew ? `in-${value}` : 'same'} className={isNew ? 'is-in' : ''}>{digit}</i>
          </span>
        )
      })}
    </span>
  )
}
