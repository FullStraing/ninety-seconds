interface Props {
  readonly isWon: boolean
  readonly solution: readonly string[] | null
  readonly onNew: () => void
  readonly onHome: () => void
}

/** The stamp over the last film. Only a lost game shows a way that works. */
export const LevelEnd = ({ isWon, solution, onNew, onHome }: Props) => (
  <div className="level-end">
    <h1 className={`stamp ${isWon ? 'is-good' : 'is-fatal'}`}>{isWon ? 'YOU MADE IT' : 'OUT OF TIME'}</h1>
    {!isWon && solution && <ol className="way-out" aria-label="One way that works">{solution.map((step) => <li key={step}>{step}</li>)}</ol>}
    <div className="actions">
      <button type="button" className="primary" onClick={onHome} autoFocus>LEVELS</button>
      <button type="button" className="secondary" onClick={onNew}>YOUR PLACE</button>
    </div>
  </div>
)
