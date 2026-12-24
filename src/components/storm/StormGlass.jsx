import './StormGlass.css'

// Where each drop falls, and how far into its fall it starts.
const DROPS = [['24%', '0s'], ['62%', '-0.3s'], ['42%', '-0.55s'], ['76%', '-0.7s'], ['14%', '-0.42s']]

/**
 * The storm's rain or snow in a glass. `full` is how much of it is down, 0 to 1; `hard`, 0 to 1,
 * is how hard it's falling now, as more drops. Only a picture: the words beside it say the same.
 */
export function StormGlass({ kind, full, hard, animate }) {
  const drops = animate && hard > 0 ? DROPS.slice(0, 2 + Math.round(hard * 3)) : []
  return (
    <div
      className={`sc-glass${animate ? ' is-moving' : ''}${full > 0 ? '' : ' is-empty'}`}
      data-kind={kind}
      style={{ '--full': Math.min(1, Math.max(0, full)) }}
      aria-hidden="true"
    >
      <div className="sc-glass-drops">
        {drops.map(([x, wait]) => <i key={x} style={{ '--x': x, '--wait': wait }} />)}
      </div>
      <div className="sc-glass-fill" />
      <div className="sc-glass-marks"><i /><i /><i /><i /></div>
    </div>
  )
}
