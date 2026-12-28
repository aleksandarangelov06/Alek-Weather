import { memo, useEffect, useState } from 'react'
import { tapIconUnder } from '../../utils/iconTap'
import { loadWeatherRadar } from '../radarChunk'
import { ForecastHome } from './ForecastHome'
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
      className={`web-panel${active ? ' web-panel--shown' : ''}${entering ? ' web-panel--entering' : ''}`}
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
  const { tab, webHome, onNavigate, onOpenPlace, stormOpen: storm, onStormClose } = props
  const forecast = webHome !== 'map'
  const radar = forecast && tab === 'radar' && !storm

  // The Radar tab loads on its first visit, then keeps its place and zoom.
  const [radarSeen, setRadarSeen] = useState(radar)
  if (radar && !radarSeen) setRadarSeen(true)

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb) => setTimeout(cb, 1500))
    const cancel = window.cancelIdleCallback ?? clearTimeout
    const id = idle(() => { loadWeatherRadar().catch(() => { /* the map retries on open */ }) })
    return () => cancel(id)
  }, [])

  // The Storm Center sits over Home rather than replacing it, so Home keeps its
  // place and open card while you look at the storm.
  // A link in the Storm Center to a forecast card goes back to Home with that card open.
  const [homeOpen, setHomeOpen] = useState(null) // { id, n }
  const openOnHome = (id) => {
    setHomeOpen((o) => ({ id, n: (o?.n ?? 0) + 1 }))
    onStormClose?.()
  }

  return (
    <div className="web-shell" onClick={tapIconUnder}>
      <Panel
        id="today"
        active={!storm && !radar}
        render={() => (forecast
          ? <ForecastHome {...props} active={!storm && !radar} openRequest={homeOpen} />
          : <MapHome {...props} active={!storm} openRequest={homeOpen} />)}
      />
      {forecast && radarSeen && (
        <Panel
          id="radar"
          active={radar}
          // A place picked off the map opens its forecast, which is on Home.
          render={() => <MapHome {...props} radarOnly active={radar} onOpenPlace={(place) => { onNavigate('today'); onOpenPlace(place) }} />}
        />
      )}
      {storm && (
        <Panel
          id="storm"
          active
          render={() => (
            <StormCenterPage
              {...props}
              weather={props.stormWeather ?? props.weather}
              active
              onNavigate={openOnHome}
              // Its way to the radar.
              onStormClose={() => { onStormClose?.(); if (forecast) onNavigate('radar') }}
            />
          )}
        />
      )}
    </div>
  )
}
