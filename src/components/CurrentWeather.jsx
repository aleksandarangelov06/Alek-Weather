import { memo, useEffect, useReducer, useRef, useState } from 'react'
import { Bookmark, RefreshCw, House } from 'lucide-react'
import { getWeatherInfo, liveWeatherCode, toTemp, tempStyle } from '../utils/weatherCodes'
import { ChangingIcon } from './ChangingIcon'
import { tapIcon } from '../utils/iconTap'
import { haptic } from '../utils/haptics'
import { placeName } from '../utils/location'

// Hold time to set the current location as home (matched by the CSS fill).
const HOME_HOLD_MS = 700

export function HouseFilled({ size = 17 }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="currentColor" fillRule="evenodd" clipRule="evenodd" stroke="none"
    >
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8Z" />
    </svg>
  )
}

function formatUpdated(date) {
  if (!date) return ''
  const seconds = Math.floor((Date.now() - date) / 1000)
  if (seconds < 60) return 'Updated just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `Updated ${minutes} min ago`
  return `Updated at ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
}

export function UpdatedText({ date }) {
  const [, tick] = useReducer((n) => n + 1, 0)
  useEffect(() => {
    if (!date) return
    const id = setInterval(tick, 30 * 1000)
    return () => clearInterval(id)
  }, [date])
  return <span className="updated-text">{formatUpdated(date)}</span>
}

// The forecast refreshes itself every 10 minutes (useStaleRefresh), so its age is only worth
// a line once that has been missed.
const OLD_MS = 15 * 60 * 1000

/** `children` once the reading from `date` is old. */
function WhenOld({ date, children }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const check = () => setNow(Date.now())
    const id = setInterval(check, 30 * 1000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', check) }
  }, [])
  return date && now - date >= OLD_MS ? children : null
}

export const CurrentWeather = memo(function CurrentWeather({ tempRef = null, hideHeader = false, compact = false, daily = null, current, minutely, radarClear = null, location, timezone, unit, saved, onSave, onRemove, isHome, hasHome, onGoHome, onSetHome, onUnsetHome, lastUpdated, onRefresh, loading, colorCoding = true, glow = true, frost = true, children }) {
  const holdTimer = useRef(null)
  const didHold   = useRef(false)
  const [holding, setHolding] = useState(false)

  const startHold = () => {
    didHold.current = false
    setHolding(true)
    holdTimer.current = setTimeout(() => {
      didHold.current = true
      setHolding(false)
      if (hasHome) onGoHome()
      else onSetHome()
      haptic('heavy')
    }, HOME_HOLD_MS)
  }
  const cancelHold = () => {
    clearTimeout(holdTimer.current)
    setHolding(false)
  }
  const handleHomeClick = () => {
    if (didHold.current) { didHold.current = false; return } // hold already handled it
    if (isHome) onUnsetHome()
    else onSetHome()
  }

  const tzOpts = timezone ? { timeZone: timezone } : {}
  const dateStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', ...tzOpts,
  })

  const info = getWeatherInfo(liveWeatherCode(current, minutely, radarClear), !current.is_day, current.severe_storm)
  const temp = toTemp(current.temperature_2m, unit)

  const currentTempStyle = tempStyle(current.temperature_2m, colorCoding, 1, glow, frost)
  const feelsLike = toTemp(current.apparent_temperature, unit)
  // Today's high and low, from the first day of the forecast.
  const hi = daily?.temperature_2m_max?.[0]
  const lo = daily?.temperature_2m_min?.[0]
  const hasRange = Number.isFinite(hi) && Number.isFinite(lo)
  const locationLine = placeName(location)

  const updated = (
    <div className="current-updated">
      <UpdatedText date={lastUpdated} />
      <button
        className={`refresh-btn ${loading ? 'spinning' : ''}`}
        onClick={onRefresh}
        aria-label="Refresh weather"
        disabled={loading}
      >
        <RefreshCw size={13} />
      </button>
    </div>
  )

  return (
    <div className="card current-card">
      {!hideHeader && (
      <div className="current-header">
        <div className="current-fav-group">
          <button
            className={`fav-btn ${isHome ? 'active' : ''}${holding ? ' fav-btn--holding' : ''}`}
            style={{ '--fav-hold-ms': `${HOME_HOLD_MS}ms` }}
            onClick={handleHomeClick}
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onPointerCancel={cancelHold}
            onContextMenu={(e) => e.preventDefault()}
            aria-label={isHome ? 'Remove home location' : 'Set as home'}
            title={isHome ? 'Tap to unset home · hold to reload home'
              : hasHome ? 'Tap to set as home · hold to go home'
              : 'Set as home'}
          >
            {isHome ? <HouseFilled size={17} /> : <House size={17} />}
          </button>
        </div>
        <div className="current-location">
          {locationLine}
        </div>
        <div className="current-date">{dateStr}</div>
        <button
          className={`save-btn ${saved ? 'saved' : ''}`}
          onClick={saved ? onRemove : onSave}
          aria-label={saved ? 'Remove from saved' : 'Save city'}
        >
          <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      )}
      {compact ? (
        // The temperature on the left; the sky, its name and today's range beside it.
        <div className="current-hero">
          <div className="current-hero-main">
            <div className="current-temp" data-lead={String(temp)[0]} ref={tempRef} style={currentTempStyle}>{temp}<span className="current-temp-unit">°{unit}</span></div>
            {Number.isFinite(current.apparent_temperature) && <div className="current-feels current-hero-feels">Feels like {feelsLike}°</div>}
            <WhenOld date={lastUpdated}>{updated}</WhenOld>
          </div>
          <div className="current-hero-side">
            <div className="current-icon" onClick={(e) => tapIcon(e.currentTarget, info.icon, e.clientX)}><ChangingIcon id={info.icon} alt={info.label} /></div>
            <div key={info.label} className="current-condition">{info.label}</div>
            {hasRange && (
              <div className="current-feels current-range">
                H {toTemp(hi, unit)}° <span aria-hidden="true">·</span> L {toTemp(lo, unit)}°
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="current-icon" onClick={(e) => tapIcon(e.currentTarget, info.icon, e.clientX)}><ChangingIcon id={info.icon} alt={info.label} /></div>
          <div className="current-temp" ref={tempRef} style={currentTempStyle}>{temp}<span className="current-temp-unit">°{unit}</span></div>
          <div key={info.label} className="current-condition">{info.label}</div>
        </>
      )}
      {!compact && <div className="current-feels">Feels like {feelsLike}°{unit}</div>}
      {!compact && updated}
      {children}
    </div>
  )
})
