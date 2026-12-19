import './HomePage.css'
import { DesktopLoader } from '../DesktopLoader'

const rep = (n) => Array.from({ length: n }, (_, i) => i)

// The same blocks as TodayPage, in the same places (see HomePage.css).
function TodaySkeleton() {
  return (
    <div className="wh wh-skeleton">
      <div className="wh-bar">
        <div>
          <div className="skeleton-line skeleton-web-place" />
          <div className="skeleton-line skeleton-web-meta" />
        </div>
      </div>

      <div className="wh-hero">
        <div className="card skeleton-card wh-panel wh-now">
          <div className="wh-reading">
            <div className="skeleton-circle skeleton-web-now-icon" />
            <div className="skeleton-line skeleton-web-now-temp" />
          </div>
          <div className="skeleton-line skeleton-web-md" />
          <div className="skeleton-line skeleton-web-lg" />
        </div>
        <div className="card skeleton-card wh-panel wh-radar skeleton-wh-radar" />
      </div>

      <div className="card skeleton-card wh-panel wh-hours">
        <div className="skeleton-line skeleton-label" />
        <div className="skeleton-tile skeleton-wh-graph" />
      </div>

      <div className="card skeleton-card wh-panel wh-days">
        <div className="skeleton-line skeleton-label" />
        <div className="wh-day-cols" style={{ '--days': 10 }}>
          {rep(10).map((i) => (
            <div key={i} className="skeleton-tile skeleton-wh-day" />
          ))}
        </div>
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
      <div className={tab === 'radar' ? 'web-page web-page--radar' : 'web-page'}>
        <Page />
      </div>
    </div>
  )
}
