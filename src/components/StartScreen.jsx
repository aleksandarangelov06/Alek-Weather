import { useEffect, useRef, useState } from 'react'
import { Bookmark, Ellipsis, House, Navigation, Search, Trash2 } from 'lucide-react'
import { WeatherIcon } from './WeatherIcon'
import { useCityConditions, conditionKey } from '../hooks/useCityConditions'
import { getWeatherInfo, toTemp } from '../utils/weatherCodes'
import { haptic } from '../utils/haptics'
import './StartScreen.css'

const MAX_CARDS = 4

const HOLD_MS = 450
const HOLD_SLOP_PX = 10

// What `pending` holds while the phone's own location is being found.
const HERE = 'here'

const FIRST_OPEN_ICON = getWeatherInfo(2, false).icon

const samePlace = (a, b) =>
  conditionKey(a) === conditionKey(b) || (a.name === b.name && (a.admin1 ?? '') === (b.admin1 ?? ''))

/**
 * The phone's start screen: the weather in `place` (the last one opened, or where the phone
 * seems to be), a search bar, and the other places. `cond` is null until its reading arrives.
 */
export function StartScreen({
  place, cond, recents, savedCities, unit, phase, busy, onSelect, onSearch, onUseLocation,
  isHome, isSaved, onSave, onUnsave, onSetHome, onClearHome, onRemoveRecent,
}) {
  const [pending, setPending] = useState(null)
  // The card whose menu is open, by conditionKey.
  const [menuKey, setMenuKey] = useState(null)

  const holdTimer = useRef(null)
  const holdStart = useRef(null)
  const didHold = useRef(false)

  const fromRecents = recents.length > 0
  const cities = (fromRecents ? recents : savedCities)
    .filter(c => !place || !samePlace(c, place))
    .slice(0, MAX_CARDS)
  const conditions = useCityConditions(cities)
  const noPlaces = !fromRecents && !savedCities.length

  const menuCity = menuKey && !busy && phase === 'visible'
    ? cities.find(c => conditionKey(c) === menuKey) ?? null
    : null

  useEffect(() => {
    if (!menuCity) return
    const onKey = (e) => { if (e.key === 'Escape') setMenuKey(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuCity])

  useEffect(() => () => clearTimeout(holdTimer.current), [])

  const openCity = (city) => {
    setPending(conditionKey(city))
    onSelect(city)
  }

  const holdMenu = (key) => {
    setMenuKey(key)
    haptic('heavy')
  }

  const cancelHold = () => {
    clearTimeout(holdTimer.current)
    holdStart.current = null
  }

  const startHold = (e, key) => {
    didHold.current = false
    // Primary button only: a right-click goes through onContextMenu instead.
    if (e.pointerType === 'mouse' && e.button !== 0) return
    holdStart.current = { x: e.clientX, y: e.clientY }
    clearTimeout(holdTimer.current)
    holdTimer.current = setTimeout(() => {
      didHold.current = true
      holdStart.current = null
      holdMenu(key)
    }, HOLD_MS)
  }

  const moveHold = (e) => {
    const start = holdStart.current
    if (!start) return
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > HOLD_SLOP_PX) cancelHold()
  }

  const handleClick = (city, key) => {
    if (didHold.current) { didHold.current = false; return }
    if (menuCity && menuKey === key) { setMenuKey(null); return }
    openCity(city)
  }

  const handleContextMenu = (e, key) => {
    e.preventDefault()
    if (holdStart.current) didHold.current = true
    cancelHold()
    if (!(menuCity && menuKey === key)) holdMenu(key)
  }

  const runAction = (action) => {
    setMenuKey(null)
    action()
  }

  const renderMenu = (city, alignEnd) => {
    const home = isHome(city)
    const saved = isSaved(city)
    return (
      <div
        className={`splash-menu${alignEnd ? ' splash-menu--end' : ''}`}
        role="menu"
        aria-label={`${city.name} options`}
      >
        <button
          className="splash-menu-item"
          role="menuitem"
          onClick={() => runAction(() => (home ? onClearHome() : onSetHome(city)))}
        >
          <House size={17} aria-hidden="true" fill={home ? 'currentColor' : 'none'} />
          <span>{home ? 'Remove as home' : 'Set as home'}</span>
        </button>
        {fromRecents && (
          <button
            className="splash-menu-item"
            role="menuitem"
            onClick={() => runAction(() => (saved ? onUnsave(city) : onSave(city)))}
          >
            <Bookmark size={17} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
            <span>{saved ? 'Remove from saved' : 'Save'}</span>
          </button>
        )}
        <button
          className="splash-menu-item splash-menu-item--danger"
          role="menuitem"
          onClick={() => runAction(() => (fromRecents ? onRemoveRecent(city) : onUnsave(city)))}
        >
          <Trash2 size={17} aria-hidden="true" />
          <span>Remove</span>
        </button>
      </div>
    )
  }

  const spinner = <span className="spinner start-spinner" role="status" aria-label="Loading" />
  const info = cond ? getWeatherInfo(cond.code, !cond.isDay, cond.severe) : null

  const hero = place ? (
    <button
      className="start-hero"
      key={cond ? 'weather' : 'waiting'}
      onClick={() => openCity(place)}
      disabled={phase !== 'visible'}
      aria-label={`${cond ? `${cond.headline ?? info.label}, ${toTemp(cond.temp, unit)}°. ` : ''}Open the forecast for ${place.name}`}
    >
      {info && (
        <span className="splash-logo-icon start-icon" aria-hidden="true">
          <WeatherIcon id={info.icon} />
        </span>
      )}
      <span className="start-headline">{cond ? cond.headline ?? info.label : place.name}</span>
      {cond && <span className="start-temp">{toTemp(cond.temp, unit)}°</span>}
      <span className="start-open">
        {busy && pending === conditionKey(place) ? spinner : 'Open forecast'}
      </span>
    </button>
  ) : (
    <div className="start-hero" key="first">
      <span className="splash-logo-icon start-icon" aria-hidden="true">
        <WeatherIcon id={FIRST_OPEN_ICON} />
      </span>
      <h1 className="start-headline">What’s it like outside?</h1>
      <p className="start-hint">Search for a city to see its forecast.</p>
    </div>
  )

  return (
    <div className={`start start--${phase}${busy ? ' start--busy' : ''}${menuCity ? ' start--menu' : ''}`}>
      <div className="start-stage">{hero}</div>
      {menuCity && (
        <div
          className="start-scrim"
          aria-hidden="true"
          onClick={() => setMenuKey(null)}
          onContextMenu={(e) => e.preventDefault()}
        />
      )}
      <div className="start-panel">
        <button className="start-search" onClick={onSearch}>
          <Search size={20} aria-hidden="true" />
          <span>Search for a city</span>
        </button>
        {noPlaces && (
          <button className="start-locate" onClick={() => { setPending(HERE); onUseLocation() }}>
            {busy && pending === HERE ? spinner : <Navigation size={18} aria-hidden="true" />}
            <span>Use my location</span>
          </button>
        )}
        {cities.length > 0 && (
          <div className="start-places">
            {cities.map((city, i) => {
              const key = conditionKey(city)
              const reading = conditions[key]
              const look = reading ? getWeatherInfo(reading.code, !reading.isDay, reading.severe) : null
              const opening = busy && pending === key
              const menuOpen = menuCity != null && menuKey === key
              return (
                <div
                  className={`start-place${opening ? ' start-place--opening' : ''}${menuOpen ? ' start-place--open' : ''}`}
                  key={key}
                >
                  <button
                    className="start-card"
                    onClick={() => handleClick(city, key)}
                    onPointerDown={(e) => startHold(e, key)}
                    onPointerMove={moveHold}
                    onPointerUp={cancelHold}
                    onPointerCancel={cancelHold}
                    onContextMenu={(e) => handleContextMenu(e, key)}
                  >
                    <span className="start-card-name">
                      {isHome(city) && <House size={14} aria-label="Home" />}
                      <span>{city.name}</span>
                    </span>
                    <span className="start-card-sub">
                      {[city.admin1, city.country_code ?? city.country].filter(Boolean).join(', ') || ' '}
                    </span>
                    <span className="start-card-now">
                      {opening ? spinner : (
                        <>
                          {look && (
                            <span className="start-card-icon">
                              <WeatherIcon id={look.icon} alt={look.label} />
                            </span>
                          )}
                          <span className={`start-card-temp${reading ? '' : ' start-card-temp--unknown'}`}>
                            {reading ? `${toTemp(reading.temp, unit)}°` : '-'}
                          </span>
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    className="start-more"
                    aria-label={`Options for ${city.name}`}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuKey(menuOpen ? null : key)}
                  >
                    <Ellipsis size={20} aria-hidden="true" />
                  </button>
                  {menuOpen && renderMenu(city, i % 2 === 1)}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
