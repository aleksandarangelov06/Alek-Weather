import { useMediaQuery } from './useMediaQuery'
import { BOARD_MQ } from './DailyPage'
import './HomePage.css'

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

function DailySkeleton() {
  const board = useMediaQuery(BOARD_MQ)
  if (board) {
    return (
      <>
        <div className="card skeleton-card web-chart-card web-board-card">
          <div className="web-page-head">
            <div className="skeleton-line skeleton-web-title" />
          </div>
          <div className="web-board">
            <div className="web-board-cols">
              {rep(7).map((i) => (
                <div key={i} className="web-board-day skeleton-web-board-day">
                  <div className="skeleton-line skeleton-web-xs" />
                  <div className="skeleton-circle skeleton-web-day-icon" />
                  <div className="skeleton-line skeleton-web-xs" />
                  <div className="skeleton-tile skeleton-web-board-plot" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="card skeleton-card web-dayview">
          <div className="skeleton-line skeleton-web-hero" />
          <div className="skeleton-tile skeleton-web-panel-chart" />
        </div>
      </>
    )
  }
  return (
    <>
      <div className="card skeleton-card web-chart-card">
        <div className="web-page-head">
          <div className="skeleton-line skeleton-web-title" />
        </div>
        <div className="skeleton-tile skeleton-web-chart" />
      </div>

      <div className="card skeleton-card web-days-card">
        {rep(7).map((i) => (
          <div key={i} className="web-day">
            <div className="web-day-row skeleton-web-day-row">
              <div className="skeleton-line skeleton-web-md" />
              <div className="skeleton-circle skeleton-web-day-icon" />
              <div className="skeleton-line skeleton-web-sm" />
              <div className="skeleton-line skeleton-web-xs" />
              <div className="skeleton-line skeleton-web-bar" />
              <div className="skeleton-line skeleton-web-xs" />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

function DetailsSkeleton() {
  return (
    <>
      <div className="web-page-head">
        <div className="skeleton-line skeleton-web-title" />
      </div>
      <div className="web-detail-grid">
        {/* Humidity, wind, pressure, visibility, UV — five panels, as rendered. */}
        {rep(5).map((i) => (
          <div key={i} className="card skeleton-card web-detail">
            <div className="web-detail-head">
              <div className="skeleton-circle skeleton-web-icon" />
              <div className="skeleton-line skeleton-label" />
            </div>
            <div className="skeleton-line skeleton-web-hero" />
            <div className="skeleton-tile skeleton-web-panel-chart" />
          </div>
        ))}
      </div>
    </>
  )
}

function RadarSkeleton() {
  return <div className="skeleton-tile skeleton-web-radar" />
}

const PAGES = {
  today: TodaySkeleton,
  daily: DailySkeleton,
  details: DetailsSkeleton,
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
