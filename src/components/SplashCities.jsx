import { useEffect, useRef, useState } from 'react'
import { Bookmark, CircleCheck, House, Search, Trash2 } from 'lucide-react'
import { WeatherIcon } from './WeatherIcon'
import { useCityConditions, conditionKey } from '../hooks/useCityConditions'
import { getWeatherInfo, toTemp } from '../utils/weatherCodes'
import { haptic } from '../utils/haptics'

const MAX_CARDS = 2

const HOLD_MS = 450
const HOLD_SLOP_PX = 10

export function SplashCities({
  recents, savedCities, unit, exiting, entering, busy, onSelect, isHome, onSearch,
  isSaved, onSave, onUnsave, onSetHome, onClearHome, onRemoveRecent,
}) {
  const [pending, setPending] = useState(null)
  // The card whose menu is open, by conditionKey.
  const [menuKey, setMenuKey] = useState(null)

  const holdTimer = useRef(null)
  const holdStart = useRef(null)
  const didHold = useRef(false)

  const fromRecents = recents.length > 0
  const cities = (fromRecents ? recents : savedCities).slice(0, MAX_CARDS)
  const conditions = useCityConditions(cities)

  const menuCity = menuKey && !busy && !exiting && !entering
    ? cities.find(c => conditionKey(c) === menuKey) ?? null
    : null

  useEffect(() => {
    if (!menuCity) return
    const onKey = (e) => { if (e.key === 'Escape') setMenuKey(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuCity])

  useEffect(() => () => clearTimeout(holdTimer.current), [])

  if (!cities.length && !onSearch) return null

  const openCity = (city) => {
    setPending(conditionKey(city))
    onSelect(city)
  }

  const openMenu = (key) => {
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
      openMenu(key)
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
    if (!(menuCity && menuKey === key)) openMenu(key)
  }

  const runAction = (action) => {
    setMenuKey(null)
    action()
  }

  const renderMenu = (city, alignEnd) => {
    const home = isHome?.(city)
    const saved = isSaved?.(city)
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
          <span>{home ? 'Remove home' : 'Set as home'}</span>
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

  return (
    <>
      {menuCity && (
        <div
          className="splash-mini-scrim"
          aria-hidden="true"
          onClick={() => setMenuKey(null)}
          onContextMenu={(e) => e.preventDefault()}
        />
      )}
      <div className={`splash-mini${exiting ? ' splash-mini--exit' : ''}${entering ? ' splash-mini--enter' : ''}${busy ? ' splash-mini--busy' : ''}${menuCity ? ' splash-mini--menu' : ''}`}>
        {onSearch && (
          <button className="splash-mini-card splash-mini-search" onClick={onSearch}>
            <Search size={18} aria-hidden="true" />
            <span>Search for a city</span>
          </button>
        )}
        {cities.length > 0 && (
        <div className="splash-mini-row">
        {cities.map((city, i) => {
          const key = conditionKey(city)
          const cond = conditions[key]
          const info = cond ? getWeatherInfo(cond.code, !cond.isDay, cond.severe) : null
          const home = isHome?.(city)
          const opening = busy && pending === key
          const menuOpen = menuCity != null && menuKey === key
          const current = fromRecents && i === 0
          return (
            <div className={`splash-mini-slot${menuOpen ? ' splash-mini-slot--open' : ''}`} key={key}>
              {menuOpen && renderMenu(city, cities.length > 1 && i === cities.length - 1)}
              <button
                className={`splash-mini-card${opening ? ' splash-mini-card--opening' : ''}${menuOpen ? ' splash-mini-card--held' : ''}`}
                aria-current={current || undefined}
                onClick={() => handleClick(city, key)}
                onPointerDown={(e) => startHold(e, key)}
                onPointerMove={moveHold}
                onPointerUp={cancelHold}
                onPointerCancel={cancelHold}
                onContextMenu={(e) => handleContextMenu(e, key)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="splash-mini-name">
                  {home && <House size={13} className="splash-mini-home" aria-label="Home" />}
                  <span className="splash-mini-name-text">{city.name}</span>
                  {current && (
                    <CircleCheck size={16} className="splash-mini-check" aria-label="Showing this weather" />
                  )}
                </span>
                <span className="splash-mini-sub">
                  {[city.admin1, city.country_code ?? city.country].filter(Boolean).join(', ') || ' '}
                </span>
                <span className="splash-mini-now">
                  {opening ? (
                    <span className="spinner splash-mini-spinner" role="status" aria-label="Loading" />
                  ) : (
                    <>
                      {info && (
                        <span className="splash-mini-icon">
                          <WeatherIcon id={info.icon} alt={info.label} />
                        </span>
                      )}
                      <span className={`splash-mini-temp${cond ? '' : ' splash-mini-temp--unknown'}`}>
                        {cond ? `${toTemp(cond.temp, unit)}°` : '-'}
                      </span>
                    </>
                  )}
                </span>
              </button>
            </div>
          )
        })}
        </div>
        )}
      </div>
    </>
  )
}
