import { nearWords } from '../../utils/nearStorm'
import './StormExtras.css'

const REACH_KM = 100
const RAD = Math.PI / 180

/** Where the nearest strong storm is: a dial with this place in the middle, and an arrow the way it's going. */
export function StormNear({ storm, units }) {
  const { where, course } = nearWords(storm, units)
  // Closer in is spread out a little, so one nearly here still stands clear of the middle.
  const r = storm.course === 'here' ? 0 : 13 + 27 * Math.sqrt(Math.min(1, storm.km / REACH_KM))
  const x = 50 + r * Math.sin(storm.bearing * RAD)
  const y = 50 - r * Math.cos(storm.bearing * RAD)
  return (
    <div className="sc-near">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="sc-near-ring" cx="50" cy="50" r="48" />
        <circle className="sc-near-ring" cx="50" cy="50" r="27" />
        <circle className="sc-near-you" cx="50" cy="50" r="4.5" />
        <path className="sc-near-storm" d="M0 -10L8 8L0 4L-8 8Z" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round(storm.toward)})`} />
      </svg>
      <div>
        <h3>{where}</h3>
        <p>Nearest strong storm</p>
        <p>{course}</p>
      </div>
    </div>
  )
}
