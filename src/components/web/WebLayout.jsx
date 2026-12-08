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

  // A day picked on Home opens This week on that day: the page is rebuilt
  // (`n` is its key) so it starts there rather than where it was left.
  const [dayFocus, setDayFocus] = useState({ n: 0, day: 0 })
  const openDay = (day) => {
    setDayFocus((f) => ({ n: f.n + 1, day }))
    props.onNavigate('daily')
  }

  // A tile picked on Home opens Details on its own reading.
  const [detailFocus, setDetailFocus] = useState({ n: 0, id: null })
  const openDetail = (id) => {
    setDetailFocus((f) => ({ n: f.n + 1, id }))
    props.onNavigate('details')
  }

  const panel = (id, render) => (id === tab || (id !== 'radar' && visited.has(id))) && (
    <Panel key={id} id={id} active={id === tab} render={render} />
  )

  return (
    <div className="web-shell">
      {panel('today', () => (stormKind
        ? <StormCenterPage {...props} active={tab === 'today'} />
        : <TodayPage {...props} onOpenDay={openDay} onOpenDetail={openDetail} />))}
      {panel('daily', () => (
        <DailyPage
          key={dayFocus.n}
          initialDay={dayFocus.day}
          weather={weather}
          unit={unit}
          units={units}
          colorCoding={colorCoding}
          airQuality={airQuality}
        />
      ))}
      {panel('details', () => (
        <DetailsPage
          weather={weather}
          unit={unit}
          units={units}
          airQuality={airQuality}
          colorCoding={colorCoding}
          focus={detailFocus}
        />
      ))}
      {panel('radar', () => (
        <RadarPage location={location} timezone={weather.timezone} radarMode={radarMode} radarSource={radarSource} weatherAnimations={props.weatherAnimations} snow={isSnowing(weather.current)} />
      ))}
    </div>
  )
}
