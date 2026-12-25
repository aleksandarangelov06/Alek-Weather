import './HomePage.css'
import './ForecastHome.css'
import { DesktopLoader } from '../DesktopLoader'
import './WebLoadingScreen.css'

// A day's temperatures, from midnight to midnight.
const CURVE = 'M0 66C8 70 14 78 22 76C34 72 42 22 56 20C70 18 76 52 100 58'
// Where each day's bar starts and how long it is, in % of its track.
const DAYS = [[24, 46], [30, 48], [12, 52], [6, 44], [18, 50], [34, 54], [40, 44]]

const Shape = ({ className, at }) => <i className={`wl-shape ${className}`} style={{ '--at': `${at}s` }} />

function Curve({ className }) {
  return (
    <svg className={className} viewBox="0 0 100 100" preserveAspectRatio="none">
      <path className="wl-area" d={`${CURVE}V100H0Z`} />
      <path className="wl-line" d={CURVE} />
    </svg>
  )
}

// The same blocks as ForecastHome, in the same places (see ForecastHome.css), with one light
// crossing them all: along the day's curve, then down the week.
function TodaySkeleton() {
  return (
    <div className="web-page wh fh fh-home wh-skeleton" aria-hidden="true">
      <div className="wl-now">
        <Shape className="wl-icon" at={0} />
        <Shape className="wl-temp" at={0.12} />
        <div className="wl-words">
          <Shape className="wl-title" at={0.24} />
          <Shape className="wl-text" at={0.36} />
        </div>
      </div>

      <div className="fh-sec">
        <Shape className="wl-label" at={0.3} />
        <Shape className="wl-band" at={0.4} />
        <div className="wl-graph">
          <Curve />
          <div className="wl-beam"><Curve className="wl-lit" /></div>
        </div>
      </div>

      <div className="fh-split">
        <div className="fh-sec fh-week">
          <Shape className="wl-label" at={0.6} />
          {DAYS.map(([left, width], k) => (
            <div key={left} className="wl-day" style={{ '--k': k }}>
              <Shape className="wl-name" at={0.7 + k * 0.1} />
              <Shape className="wl-dot" at={0.76 + k * 0.1} />
              <span className="wl-track" style={{ '--left': `${left}%`, '--width': `${width}%` }}><Shape className="wl-bar" at={0.84 + k * 0.1} /></span>
            </div>
          ))}
        </div>
        <div className="card wh-panel wh-radar skeleton-wh-radar" />
      </div>
    </div>
  )
}

// The map page waits behind the same loader the radar keeps up until it has a frame.
function RadarSkeleton() {
  return <div className="dl-host"><DesktopLoader /></div>
}

const PAGES = {
  today: TodaySkeleton,
  radar: RadarSkeleton,
}

export function WebLoadingScreen({ tab = 'today' }) {
  const Page = PAGES[tab] ?? TodaySkeleton
  return (
    <div className="web-shell loading-screen" role="status" aria-label="Fetching weather">
      {tab === 'radar' ? <div className="web-page web-page--radar"><Page /></div> : <Page />}
    </div>
  )
}
