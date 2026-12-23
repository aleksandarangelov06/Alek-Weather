import { StormSign } from './StormSign'
import './StormMark.css'

// Two rings cut in four by a crosshair. Drawn once dim and once lit; the lit pair only
// shows inside the beam that goes round.
export function Rings() {
  return (
    <svg viewBox="0 0 100 100" fill="none" stroke="currentColor">
      <circle cx="50" cy="50" r="45" strokeWidth="8" pathLength="4" strokeDasharray="0.92 0.08" strokeDashoffset="-0.04" />
      <circle cx="50" cy="50" r="31" strokeWidth="13" pathLength="4" strokeDasharray="0.884 0.116" strokeDashoffset="-0.058" />
    </svg>
  )
}

/** The Storm Center's mark: the storm's own sign, or a bolt, on a radar scope. */
export function StormMark({ sign, color, still = false }) {
  return (
    <span className={`storm-mark${still ? ' is-still' : ''}`} style={color ? { '--mark': color } : undefined} aria-hidden="true">
      <Rings />
      <span className="storm-mark-lit"><Rings /></span>
      <StormSign kind={sign} className="storm-mark-sign" />
    </span>
  )
}
