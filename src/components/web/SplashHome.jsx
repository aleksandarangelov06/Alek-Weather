import { useEffect, useState } from 'react'
import { ArrowLeft, House, Navigation, X } from 'lucide-react'
import { SearchBar } from '../SearchBar'
import { WeatherIcon } from '../WeatherIcon'
import { useCityConditions, conditionKey } from '../../hooks/useCityConditions'
import { getWeatherInfo, toTemp } from '../../utils/weatherCodes'
import { sameCity } from '../../utils/location'

const MAX_CARDS = 3

export function SplashHome({
  recents, savedCities, home, unit, exiting, busy, active, showSaved, onCloseSaved,
  onSelect, onRemoveRecent, onRemoveSaved, onRemoveHome,
  onSearch, searchResults, onSelectResult, onUseLocation, onExplore, onClearSearch,
  isSaved, isHome, here,
}) {
  const [seed, setSeed] = useState(null) // { char, n }

  useEffect(() => {
    if (!active) return
    const handler = (e) => {
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return
      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      e.preventDefault()
      setSeed(prev => ({ char: e.key, n: (prev?.n ?? 0) + 1 }))
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [active])

  const [pending, setPending] = useState(null)

  const recentRow = recents.slice(0, MAX_CARDS)
  const saved = [
    ...(home ? [home] : []),
    ...savedCities.filter((c) => !(home && sameCity(c, home))),
  ]
  const conditions = useCityConditions(showSaved ? saved : recentRow)
  const empty = showSaved ? false : recentRow.length === 0

  const openCity = (city) => {
    setPending(conditionKey(city))
    onSelect(city)
  }

  const removeSaved = (city) => (home && sameCity(city, home) ? onRemoveHome() : onRemoveSaved(city))

  if (showSaved) return (
    <div className={`splash-home splash-home--saved${exiting ? ' splash-home--exit' : ''}${busy ? ' splash-home--busy' : ''}`}>
      <div className="splash-saved-head">
        <button className="splash-saved-back" onClick={onCloseSaved} aria-label="Back to home">
          <ArrowLeft size={18} />
        </button>
        <h2 className="splash-saved-title">Saved locations</h2>
        {saved.length > 0 && <span className="splash-saved-count">{saved.length}</span>}
      </div>
      {saved.length > 0 ? (
        <div className={`splash-places${saved.length <= 3 ? ' splash-places--few' : ''}`}>
          <div className="splash-recents">
            <div className="splash-city-grid">
              {saved.map((city) => renderCard(city, removeSaved, false))}
            </div>
          </div>
        </div>
      ) : (
        <p className="splash-home-hint splash-saved-empty">
          No saved locations yet. Open a forecast and tap the bookmark to save a place here.
        </p>
      )}
    </div>
  )

  return (
    <div className={`splash-home${exiting ? ' splash-home--exit' : ''}${busy ? ' splash-home--busy' : ''}${empty ? ' splash-home--empty' : ''}`}>
      <div className="splash-search">
        <SearchBar
          bounce
          unit={unit}
          key={seed?.n ?? 0}
          initialQuery={seed?.char}
          autoFocus={!!seed}
          onSearch={onSearch}
          results={searchResults}
          onSelect={onSelectResult}
          onUseLocation={onUseLocation}
          onExplore={onExplore}
          onClear={onClearSearch}
          onActivate={() => {}}
          recents={recents}
          onRemoveRecent={onRemoveRecent}
          isSaved={isSaved}
          isHome={isHome}
        />
      </div>

      {here && (
        <button
          className="splash-here"
          onClick={() => openCity(here)}
          aria-label={`Show weather for ${here.name}`}
        >
          {busy && pending === conditionKey(here)
            ? <span className="spinner splash-here-spinner" role="status" aria-label="Loading" />
            : <Navigation size={13} aria-hidden="true" />}
          {here.name}
        </button>
      )}

      {!empty && (
        <div className="splash-places splash-places--few">
          <div className="splash-recents">
            <div className="section-label">Recent locations</div>
            <div className="splash-city-grid">
              {recentRow.map((city, i) => renderCard(city, onRemoveRecent, i === 0))}
            </div>
          </div>
        </div>
      )}
    </div>
  )

  function renderCard(city, onRemove, showing) {
    const key = conditionKey(city)
    const cond = conditions[key]
    const info = cond ? getWeatherInfo(cond.code, !cond.isDay, cond.severe) : null
    const atHome = isHome?.(city)
    const opening = busy && pending === key
    return (
      <div className={`splash-city${opening ? ' splash-city--opening' : ''}`} key={key}>
        <button className="splash-city-btn" onClick={() => openCity(city)}>
          <span className="splash-city-name">
            {atHome && <House size={14} className="splash-city-home" aria-label="Home" />}
            {city.name}
            {showing && (
              <Navigation size={14} className="splash-city-here" aria-label="Showing this weather" />
            )}
          </span>
          <span className="splash-city-sub">
            {[city.admin1, city.country_code ?? city.country].filter(Boolean).join(', ') || ' '}
          </span>
          <span className="splash-city-now">
            {opening ? (
              <span className="spinner splash-city-spinner" role="status" aria-label="Loading" />
            ) : (
              <>
                {info && (
                  <span className="splash-city-icon">
                    <WeatherIcon id={info.icon} alt={info.label} />
                  </span>
                )}
                <span className={`splash-city-temp${cond ? '' : ' splash-city-temp--unknown'}`}>
                  {cond ? `${toTemp(cond.temp, unit)}°` : '-'}
                </span>
              </>
            )}
          </span>
          <span className="splash-city-feels">
            {cond ? `Feels like ${toTemp(cond.feels, unit)}°` : ' '}
          </span>
        </button>
        <button
          className="splash-city-remove"
          onClick={() => onRemove(city)}
          aria-label={`Remove ${city.name}`}
        >
          <X size={14} />
        </button>
      </div>
    )
  }
}
