/**
 * A storm chart with its levels named beside it, lowest first, each on a dotted line that
 * runs behind the data. `reached` says which levels the storm gets to. The chart comes first
 * in `children`, and what follows sits under it.
 */
export function PlotScale({ names, reached, className = '', children }) {
  return (
    <div className={`sc-scale ${className}`}>
      <div className="sc-names" aria-hidden="true">
        {names.map((name, k) => <span key={name} className={reached(k) ? 'on' : undefined}>{name}</span>).reverse()}
      </div>
      {children}
    </div>
  )
}

/** The dotted lines themselves, drawn first inside the plot so the data covers them. */
export const PlotLines = ({ names }) => names.map((name, k) => (
  <i key={name} className="sc-line" style={{ bottom: `${((k + 0.5) * 100) / names.length}%` }} />
))
