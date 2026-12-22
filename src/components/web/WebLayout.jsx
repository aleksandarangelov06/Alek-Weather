import { memo, useEffect, useState } from 'react'
import { loadWeatherRadar } from '../radarChunk'
import { MapHome } from './MapHome'
import { StormCenterPage } from './StormCenterPage'

const Panel = memo(function Panel({ id, active, render }) {
  const [entering, setEntering] = useState(active)
  const [wasActive, setWasActive] = useState(active)
  if (active !== wasActive) {
    setWasActive(active)
    if (active) setEntering(true)
  }

  return (
    <div
      className={`web-panel${entering ? ' web-panel--entering' : ''}`}
      id={`web-panel-${id}`}
      role="tabpanel"
      aria-labelledby={`web-tab-${id}`}
      hidden={!active}
      onAnimationEnd={(e) => { if (e.target.classList.contains('web-page')) setEntering(false) }}
    >
      {render()}
    </div>
  )
}, (prev, next) => !prev.active && !next.active)

export function WebLayout(props) {
  const { stormOpen: storm, onStormClose } = props

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb) => setTimeout(cb, 1500))
    const cancel = window.cancelIdleCallback ?? clearTimeout
    const id = idle(() => { loadWeatherRadar().catch(() => { /* the map retries on open */ }) })
    return () => cancel(id)
  }, [])

  // The Storm Center sits over Home rather than replacing it, so the map keeps its
  // place, zoom and open card while you look at the storm.
  // A link in the Storm Center to a forecast card goes back to Home with that card open.
  const [homeOpen, setHomeOpen] = useState(null) // { id, n }
  const openOnHome = (id) => {
    setHomeOpen((o) => ({ id, n: (o?.n ?? 0) + 1 }))
    onStormClose?.()
  }

  return (
    <div className="web-shell">
      <Panel
        id="today"
        active={!storm}
        render={() => <MapHome {...props} active={!storm} openRequest={homeOpen} />}
      />
      {storm && (
        <Panel
          id="storm"
          active
          render={() => <StormCenterPage {...props} weather={props.stormWeather ?? props.weather} active onNavigate={openOnHome} />}
        />
      )}
    </div>
  )
}
