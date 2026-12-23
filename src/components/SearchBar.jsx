import { memo, useState, useRef, useEffect } from 'react'
import { Search, MapPin, X, Clock, Bookmark, House, Compass } from 'lucide-react'
import { sameCity } from '../utils/location'
import { PlaceGlance } from './PlaceRows'
import { useSearchConditions } from '../hooks/useSearchConditions'
import { placeKey } from '../hooks/placeConditions'

// The box's rows. Once it closes they stay as they last were while it leaves.
const HeldRows = memo(({ children }) => children, (prev, next) => !next.open)

// `bounce`: the box under the bar leaves with an animation (search-box-out, in the web
// styles) instead of at once.
export function SearchBar({ bounce = false, unit = 'F', onSearch, results, onSelect, onUseLocation, onExplore, onClear, onActivate, autoFocus, initialQuery, recents, onRemoveRecent, isSaved, isHome, children }) {
  const [query, setQuery] = useState(initialQuery ?? '')
  const [open, setOpen] = useState(!!initialQuery)
  const [pendingSearch, setPendingSearch] = useState(false)
  const timerRef = useRef(null)
  const blurTimerRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
    if (initialQuery) {
      clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => onSearch(initialQuery), 0)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleChange = (e) => {
    const val = e.target.value
    setQuery(val)
    setOpen(true)
    setPendingSearch(true)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => { setPendingSearch(false); onSearch(val) }, 300)
  }

  const handleClear = () => {
    setQuery('')
    setOpen(false)
    setPendingSearch(false)
    clearTimeout(timerRef.current)
    onClear()
    inputRef.current?.focus()
  }

  const handleSelect = (city) => {
    setQuery(`${city.name}${city.admin1 ? `, ${city.admin1}` : ''}, ${city.country_code}`)
    setOpen(false)
    onSelect(city)
  }

  useEffect(() => () => {
    clearTimeout(timerRef.current)
    clearTimeout(blurTimerRef.current)
  }, [])

  const hasQuery = query.trim().length > 0
  const [boxUp, setBoxUp] = useState(open)
  if (open && !boxUp) setBoxUp(true)
  const showDropdown = open || (bounce && boxUp)

  const dedupedResults = results.reduce((acc, city) => {
    if (!acc.some(c => sameCity(c, city))) acc.push(city)
    return acc
  }, [])
  const glances = useSearchConditions(hasQuery ? dedupedResults : [])
  // Rows are keyed by the whole result set, so a new set remounts them and
  // replays their entrance (the desktop bounce in WebApp.css).
  const resultSet = dedupedResults.map(c => `${c.latitude},${c.longitude}`).join('|')

  return (
    <div className="search-wrapper">
      <div className={`search-bar ${open ? 'focused' : ''}`}>
        <Search size={17} className="search-icon" />
        <input
          ref={inputRef}
          type="text"
          placeholder="Search for a city..."
          value={query}
          onChange={handleChange}
          onFocus={() => { clearTimeout(blurTimerRef.current); setOpen(true); onActivate?.() }}
          onBlur={() => {
            clearTimeout(blurTimerRef.current)
            blurTimerRef.current = setTimeout(() => setOpen(false), 150)
          }}
          autoComplete="off"
        />
        {query && (
          <button className="clear-btn" onClick={handleClear} aria-label="Clear">
            <X size={15} />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          className={`search-dropdown${open ? '' : ' is-leaving'}`}
          inert={!open}
          onMouseDown={(e) => e.preventDefault()}
          onAnimationEnd={(e) => { if (!open && e.animationName === 'search-box-out') setBoxUp(false) }}
        >
          <HeldRows open={open}>
          <button className="dropdown-item location-item" onMouseDown={onUseLocation}>
            <MapPin size={15} />
            <span>Use my location</span>
          </button>

          {!hasQuery && recents?.length > 0 && (
            <>
              <div className="recent-header">Recent</div>
              {recents.map((city, i) => (
                <div key={i} className="recent-item">
                  <button className="recent-item-btn" onMouseDown={() => handleSelect(city)}>
                    <Clock size={13} className="recent-icon" />
                    <span className="city-name">{city.name}</span>
                    <span className="city-sub">{[city.admin1, city.country_code].filter(Boolean).join(', ')}</span>
                  </button>
                  <button
                    className="recent-remove-btn"
                    onMouseDown={(e) => { e.stopPropagation(); onRemoveRecent(city) }}
                    aria-label="Remove"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </>
          )}

          {!hasQuery && children}

          {!hasQuery && onExplore && (
            <button className="dropdown-item location-item explore-item" onClick={onExplore}>
              <Compass size={15} aria-hidden="true" />
              <span>Explore the weather</span>
            </button>
          )}

          {hasQuery && dedupedResults.map((city, i) => {
            const home = isHome?.(city)
            const saved = !home && isSaved?.(city)
            return (
              <button
                key={`${resultSet}#${i}`}
                className="dropdown-item search-result"
                style={{ '--i': i }}
                onMouseDown={() => handleSelect(city)}
              >
                <span className="city-name">{city.name}</span>
                <span className="city-sub">
                  {[city.admin1, city.country].filter(Boolean).join(', ')}
                </span>
                <PlaceGlance glance={glances[placeKey(city)]} unit={unit} wait />
                {home && <House size={14} className="dropdown-saved-icon" aria-label="Home" />}
                {saved && <Bookmark size={14} className="dropdown-saved-icon" aria-label="Saved" />}
              </button>
            )
          })}
          {hasQuery && results.length === 0 && !pendingSearch && (
            <div className="dropdown-empty">No results found</div>
          )}
          </HeldRows>
        </div>
      )}
    </div>
  )
}
