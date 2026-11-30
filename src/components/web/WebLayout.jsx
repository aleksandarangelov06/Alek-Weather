import { memo, useEffect, useState } from 'react'
import { loadWeatherRadar } from '../radarChunk'
import { TodayPage } from './TodayPage'
import { StormCenterPage } from './StormCenterPage'
import { DailyPage } from './DailyPage'
import { DetailsPage } from './DetailsPage'
import { RadarPage } from './RadarPage'
import { isSnowing } from '../../utils/conditions'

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
  const {
    weather, location, airQuality, radarMode, radarSource, unit, units, colorCoding, tab, stormKind,
  } = props

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb) => setTimeout(cb, 1500))
    const cancel = window.cancelIdleCallback ?? clearTimeout
    const id = idle(() => { loadWeatherRadar().catch(() => { /* the tab retries on open */ }) })
    return () => cancel(id)
  }, [])

  const [visited, setVisited] = useState(() => new Set([tab]))
  if (tab !== 'radar' && !visited.has(tab)) setVisited(new Set(visited).add(tab))

  const panel = (id, render) => (id === tab || (id !== 'radar' && visited.has(id))) && (
    <Panel key={id} id={id} active={id === tab} render={render} />
  )

  return (
    <div className="web-shell">
      {panel('today', () => (stormKind
        ? <StormCenterPage {...props} active={tab === 'today'} />
        : <TodayPage {...props} />))}
      {panel('daily', () => <DailyPage weather={weather} unit={unit} units={units} colorCoding={colorCoding} airQuality={airQuality} />)}
      {panel('details', () => (
        <DetailsPage
          weather={weather}
          unit={unit}
          units={units}
          airQuality={airQuality}
          colorCoding={colorCoding}
        />
      ))}
      {panel('radar', () => (
        <RadarPage location={location} timezone={weather.timezone} radarMode={radarMode} radarSource={radarSource} weatherAnimations={props.weatherAnimations} snow={isSnowing(weather.current)} />
      ))}
    </div>
  )
}
