import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Bookmark, ChevronDown, History, House, MapPin, RefreshCw,
} from 'lucide-react'
import { HouseFilled, UpdatedText } from '../CurrentWeather'
import { WeatherIcon } from '../WeatherIcon'
import { getWeatherInfo, toTemp } from '../../utils/weatherCodes'
import { placeName, sameCity, shortPlaceName } from '../../utils/location'
import { useHeaderSlot } from './useHeaderSlot'
import './MapHome.css'
import './WebPlaceCard.css'

const MAX_PLACES = 6
const MAX_RECENTS = 5
// Below this much room beside the tabs, the card drops the temperature, so the
// name and the last update aren't cut short; below the next, its second line;
// and below the last, all but its icon.
const ROOM_FULL = 350
const ROOM_META = 265
const ROOM_NAME = 120

// The place on show, at the top right of the tab bar on every page but Search:
// its name, the date and the last update, and a menu to save it, make it home,
// refresh it or switch to another place.
function PlaceCard({
  location, weather, liveCode, unit, places, recents = [], home, onPlaceSelect,
  lastUpdated, loading, onRefresh, refreshFailed,
  saved, onSave, onRemove, isHome, onSetHome, onUnsetHome,
}) {
  const rootRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [folding, setFolding] = useState(false) // the menu on its way out
  const close = () => { setOpen(false); setFolding(true) }
  const room = useHeaderSlot(rootRef, 'right', ROOM_FULL)

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) close() }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      close()
      rootRef.current?.querySelector('.wp-card')?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Home first, then the saved places, each once, the one on show left out.
  const others = []
  for (const p of [home, ...(places ?? [])]) {
    if (p && !sameCity(p, location) && !others.some((q) => sameCity(q, p))) others.push(p)
  }
  const kept = others.slice(0, MAX_PLACES)
  // Then the places looked at lately, newest first, without the ones above.
  const recent = []
  for (const p of recents ?? []) {
    if (recent.length >= MAX_RECENTS) break
    if (p && !sameCity(p, location) && !kept.some((q) => sameCity(q, p)) && !recent.some((q) => sameCity(q, p))) recent.push(p)
  }

  const { current, timezone } = weather
  const info = getWeatherInfo(liveCode ?? current.weather_code, !current.is_day, current.severe_storm)
  const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: timezone })
  const size = room >= ROOM_FULL ? 'full' : room >= ROOM_META ? 'meta' : room >= ROOM_NAME ? 'name' : 'icon'
  const PlaceIcon = isHome ? HouseFilled : MapPin
  const pick = (fn) => () => { close(); fn() }

  return (
    <div className={`wp wp--${size}${open ? ' is-open' : ''}`} ref={rootRef} data-map-keys="off">
      <button
        type="button"
        className="aw-glass wp-card"
        onClick={() => { if (open) close(); else { setFolding(false); setOpen(true) } }}
        aria-expanded={open}
        aria-controls="wp-menu"
        aria-label={`${placeName(location)}, ${toTemp(current.temperature_2m, unit)}° and ${info.label}. Place options`}
      >
        <span className="wp-pin" aria-hidden="true"><PlaceIcon size={16} /></span>
        <span className="wp-text" aria-hidden="true">
          <b className="wp-name">{shortPlaceName(location)}</b>
          <small className="wp-meta">
            {dateStr}
            <span className="wp-dot">·</span>
            <UpdatedText date={lastUpdated} />
          </small>
        </span>
        <span className="wp-now" aria-hidden="true">
          <WeatherIcon id={info.icon} alt="" />
          <b>{toTemp(current.temperature_2m, unit)}°</b>
        </span>
        <ChevronDown size={16} className="wp-chev" aria-hidden="true" />
      </button>

      {(open || folding) && (
        <div
          className={`aw-glass wp-menu${open ? '' : ' is-leaving'}`}
          id="wp-menu"
          role="group"
          aria-label="Place options"
          inert={!open}
          onAnimationEnd={(e) => { if (e.animationName === 'wp-menu-out') setFolding(false) }}
        >
          <p className="wp-kicker">This place</p>
          <p className="wp-where">
            <b>{placeName(location)}</b>
            <small>{dateStr} · <UpdatedText date={lastUpdated} /></small>
          </p>
          <button
            type="button"
            className={`wm-toggle${isHome ? ' is-on' : ''}`}
            aria-pressed={isHome}
            onClick={isHome ? onUnsetHome : onSetHome}
          >
            {isHome ? <HouseFilled size={16} aria-hidden="true" /> : <House size={16} aria-hidden="true" />}
            <span className="wm-toggle-label">Home location</span>
            <span className="wm-switch" aria-hidden="true"><i /></span>
          </button>
          <button
            type="button"
            className={`wm-toggle${saved ? ' is-on' : ''}`}
            aria-pressed={saved}
            onClick={saved ? onRemove : onSave}
          >
            <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
            <span className="wm-toggle-label">Saved</span>
            <span className="wm-switch" aria-hidden="true"><i /></span>
          </button>
          <button
            type="button"
            className="wm-toggle wp-row"
            onClick={onRefresh}
            disabled={loading}
            aria-keyshortcuts="R"
          >
            <RefreshCw size={16} className={loading ? 'wp-spin' : undefined} aria-hidden="true" />
            <span className="wm-toggle-label">{loading ? 'Refreshing…' : 'Refresh'}</span>
            <kbd className="wp-key" aria-hidden="true">R</kbd>
          </button>
          {refreshFailed && !loading && (
            <p className="wp-note" role="status">Couldn’t refresh. Showing the last reading.</p>
          )}

          {kept.length > 0 && (
            <>
              <p className="wp-kicker">Your places</p>
              <ul className="wp-places">
                {kept.map((p) => {
                  const Icon = home && sameCity(p, home) ? House : MapPin
                  return (
                    <li key={`${p.latitude},${p.longitude}`}>
                      <button type="button" className="wm-toggle wp-row" onClick={pick(() => onPlaceSelect(p))}>
                        <Icon size={16} aria-hidden="true" />
                        <span className="wm-toggle-label">{placeName(p)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {recent.length > 0 && (
            <>
              <p className="wp-kicker">Recent</p>
              <ul className="wp-places">
                {recent.map((p) => (
                  <li key={`${p.latitude},${p.longitude}`}>
                    <button type="button" className="wm-toggle wp-row" onClick={pick(() => onPlaceSelect(p))}>
                      <History size={16} aria-hidden="true" />
                      <span className="wm-toggle-label">{placeName(p)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// Once it isn't shown, it keeps what it last said: the forecast it reads from is already gone.
const HeldCard = memo(PlaceCard, (prev, next) => !next.show)

/** The place card, which bounces out when `show` ends rather than vanishing. */
export function WebPlaceCard(props) {
  const { show } = props
  const [up, setUp] = useState(show)
  if (show && !up) setUp(true)
  const holdRef = useRef(null)

  // The page decides whether the card shows the temperature (see .wp-now), and the page goes
  // first. So the card leaves as it last looked, instead of growing on its way out.
  const bare = useRef(false)
  useLayoutEffect(() => {
    const hold = holdRef.current
    if (!hold) return
    hold.toggleAttribute('data-bare', !show && bare.current)
    if (!show) return
    const now = hold.querySelector('.wp-now')
    const look = () => { bare.current = getComputedStyle(now).display === 'none' }
    look()
    const ro = new ResizeObserver(look)
    ro.observe(hold.querySelector('.wp-card'))
    return () => ro.disconnect()
  }, [show])

  if (!up) return null
  return (
    <div
      ref={holdRef}
      className={`wp-hold${show ? '' : ' is-leaving'}`}
      inert={!show}
      onAnimationEnd={(e) => { if (!show && e.animationName === 'wp-out') setUp(false) }}
    >
      <HeldCard {...props} />
    </div>
  )
}
