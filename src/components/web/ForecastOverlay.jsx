import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { BriefingCard } from '../BriefingCard'
import { PrecipNowcast } from '../PrecipNowcast'
import { PrecipTotals } from '../PrecipTotals'
import { SourceNote } from '../SourceNote'
import { DailyPage } from './DailyPage'
import { DetailsPage } from './DetailsPage'
import { HoursExplorer } from './HoursExplorer'
import { NowPanel } from './TodayPage'
import { placeName } from '../../utils/location'
import { rainEnds } from '../../utils/rainSoon'

const DETAIL_TITLES = {
  precip: 'Precipitation', wind: 'Wind', humidity: 'Humidity', uv: 'UV index',
  air: 'Air quality', visibility: 'Visibility', sun: 'Sun and moon',
}

// ---- The overlay a tile opens into ----------------------------------------

function MapOverlay({ title, wide, full, closing, onClose, headRef, children }) {
  const closeRef = useRef(null)
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }) }, [])
  return (
    <section
      className={`aw-glass wm-card wm-overlay${wide ? ' wm-overlay--wide' : ''}${full ? ' wm-overlay--full' : ''}${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-label={title}
      data-map-keys="off"
    >
      <header className="wm-overlay-head">
        <h2>{title}</h2>
        {headRef && <div ref={headRef} className="wm-overlay-head-slot" />}
        <button ref={closeRef} type="button" className="wm-overlay-close" onClick={onClose} aria-label={`Close ${title}`} title="Close (Esc)">
          <X size={18} />
        </button>
      </header>
      <div className="wm-overlay-body">{children}</div>
    </section>
  )
}

/** What a forecast card opens into, over either Home. `overlay` is from useForecastOverlay. */
export function ForecastOverlay({
  overlay, closing, onClose, weather, location, unit, units, airQuality, colorCoding, nowcastMode, radarClear, radarTrend, liveCode,
}) {
  const { current, hourly, daily, timezone } = weather
  // Where a view can put controls of its own, up in the overlay's header.
  const [overlayHead, setOverlayHead] = useState(null)

  const view = (() => {
    const { id } = overlay
    if (id === 'now') {
      return {
        title: placeName(location),
        body: (
          <div className="wh wm-stack">
            <NowPanel
              weather={weather}
              unit={unit}
              units={units}
              colorCoding={colorCoding}
              liveCode={liveCode}
            />
            <div className="wh-precip">
              <PrecipNowcast
                minutely={weather.minutely_15}
                currentTime={current.time}
                mode={nowcastMode}
                current={current}
                radarClear={radarClear}
                radarTrend={radarTrend}
                wide
              />
              <PrecipTotals hourly={hourly} timezone={timezone} units={units} liveCode={liveCode} current={current} minutely={weather.minutely_15} radarClear={radarClear} />
            </div>
            <footer className="wh-foot">
              <SourceNote current={current} minutely={weather.minutely_15} radarClear={radarClear} conditions />
            </footer>
          </div>
        ),
      }
    }
    if (id === 'briefing') {
      return {
        title: 'Briefing',
        wide: true,
        full: true,
        head: true,
        body: (
          <div className="wh wm-stack">
            <BriefingCard
              liveCode={liveCode} wetEnds={rainEnds(weather, liveCode)}
              hourly={hourly}
              daily={daily}
              current={current}
              yesterday={weather.yesterday}
              timezone={timezone}
              unit={unit}
              units={units}
              airQuality={airQuality}
              colorCode={colorCoding.glance}
              className="wm-brief"
              headSlot={overlayHead}
              place={location}
            />
          </div>
        ),
      }
    }
    if (id === 'hours') {
      return {
        title: 'Next 48 hours',
        wide: true,
        full: true,
        head: true,
        body: (
          <HoursExplorer weather={weather} unit={unit} units={units} colorCoding={colorCoding} radarClear={radarClear} headSlot={overlayHead} />
        ),
      }
    }
    if (id === 'daily') {
      return {
        title: 'This week',
        wide: true,
        full: true,
        head: true,
        body: (
          <DailyPage
            key={overlay.n}
            initialDay={overlay.day ?? 0}
            headSlot={overlayHead}
            weather={weather}
            unit={unit}
            units={units}
            colorCoding={colorCoding}
            airQuality={airQuality}
          />
        ),
      }
    }
    if (id === 'details') {
      return {
        title: 'Details',
        wide: true,
        body: (
          <DetailsPage weather={weather} liveCode={liveCode} unit={unit} units={units} airQuality={airQuality} colorCoding={colorCoding} />
        ),
      }
    }
    if (id.startsWith('detail:')) {
      const reading = id.slice(7)
      return {
        title: DETAIL_TITLES[reading] ?? 'Details',
        wide: true,
        body: (
          <DetailsPage
            weather={weather}
            liveCode={liveCode}
            unit={unit}
            units={units}
            airQuality={airQuality}
            colorCoding={colorCoding}
            focus={{ n: overlay.n, id: reading }}
          />
        ),
      }
    }
    return null
  })()

  if (!view) return null
  return (
    <MapOverlay key={overlay.id} title={view.title} wide={view.wide} full={view.full} closing={closing} onClose={onClose} headRef={view.head ? setOverlayHead : undefined}>
      {view.body}
    </MapOverlay>
  )
}
