import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Bookmark, Clock, Compass, House, LocateFixed, MapPin, Search, SearchX, X } from 'lucide-react'
import { sameCity, placeRegion } from '../utils/location'
import { PlaceRow, PlaceSection, PlaceGlance } from './PlaceRows'
import { useSearchConditions } from '../hooks/useSearchConditions'
import { placeKey } from '../hooks/placeConditions'

const region = placeRegion

function Highlight({ text, query }) {
  const q = query.trim()
  if (!q || !text.toLowerCase().startsWith(q.toLowerCase())) return text
  return (
    <>
      <mark className="ss-match">{text.slice(0, q.length)}</mark>
      {text.slice(q.length)}
    </>
  )
}

const Row = PlaceRow
const Section = PlaceSection

export function SearchSheet({
  barRef, initialQuery, onBack, onSearch, results, onClear, unit = 'F',
  onSelect, onSelectPlace, onUseLocation, onExplore,
  recents = [], onRemoveRecent, cities = [], onRemoveSaved, home, onRemoveHome,
  isSaved, isHome, currentLocation,
  onSaveCurrent, onUnsaveCurrent, onSetHomeCurrent, onUnsetHomeCurrent,
}) {
  const [query, setQuery] = useState(initialQuery ?? '')
  const [searching, setSearching] = useState(!!initialQuery)
  const timerRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    inputRef.current?.focus()
    if (initialQuery) timerRef.current = setTimeout(() => onSearch(initialQuery), 0)
    return () => clearTimeout(timerRef.current)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const [seenResults, setSeenResults] = useState(results)
  if (results !== seenResults) {
    setSeenResults(results)
    setSearching(false)
  }

  const handleChange = (e) => {
    const val = e.target.value
    setQuery(val)
    clearTimeout(timerRef.current)
    if (!val.trim()) { setSearching(false); onClear(); return }
    setSearching(true)
    timerRef.current = setTimeout(() => onSearch(val), 300)
  }

  const clear = () => {
    setQuery('')
    setSearching(false)
    clearTimeout(timerRef.current)
    onClear()
    inputRef.current?.focus()
  }

  const hasQuery = query.trim().length > 0

  const matches = hasQuery
    ? results.reduce((acc, c) => (acc.some(a => sameCity(a, c)) ? acc : [...acc, c]), [])
    : []

  const glances = useSearchConditions(matches)

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && matches[0]) { e.preventDefault(); onSelect(matches[0]) }
    else if (e.key === 'Escape') { e.preventDefault(); query ? clear() : onBack() }
  }

  const saved = home ? cities.filter(c => !sameCity(c, home)) : cities
  const places = [home, ...saved].filter(Boolean)
  const recentList = recents.filter(r => !places.some(p => sameCity(p, r)))
  const isCurrent = (c) => !!currentLocation && sameCity(currentLocation, c)
  const currentBadge = <span className="ss-badge">Current</span>

  return (
    <div className="ss">
      <div className="ss-bar" ref={barRef}>
        <button className="ss-back" onClick={onBack} aria-label="Close search">
          <ArrowLeft size={20} />
        </button>
        <label className="ss-field">
          <Search size={18} className="ss-field-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            placeholder="Search for a city"
            aria-label="Search for a city"
            value={query}
            onChange={handleChange}
            onKeyDown={onKeyDown}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {query && (
            <button className="ss-clear" onClick={clear} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </label>
      </div>

      <div className={`ss-body ${hasQuery ? 'ss-body--results' : 'ss-body--home'}`}>
        {!hasQuery && (
          <>
            {currentLocation && (
              <Section title="Showing now">
                <div className="ss-here">
                  <span className="ss-row-text">
                    <span className="ss-row-name">{currentLocation.name}</span>
                    <span className="ss-row-sub">{region(currentLocation, { full: true })}</span>
                  </span>
                  <div className="ss-here-actions">
                    {(() => {
                      const homeOn = !!isHome?.(currentLocation)
                      const savedOn = !!isSaved?.(currentLocation)
                      return (
                        <>
                          <button
                            className={`ss-chip${homeOn ? ' is-on' : ''}`}
                            aria-pressed={homeOn}
                            onClick={homeOn ? onUnsetHomeCurrent : onSetHomeCurrent}
                          >
                            <House size={15} fill={homeOn ? 'currentColor' : 'none'} aria-hidden="true" />
                            {homeOn ? 'Home' : 'Set as home'}
                          </button>
                          <button
                            className={`ss-chip${savedOn ? ' is-on' : ''}`}
                            aria-pressed={savedOn}
                            onClick={savedOn ? onUnsaveCurrent : onSaveCurrent}
                          >
                            <Bookmark size={15} fill={savedOn ? 'currentColor' : 'none'} aria-hidden="true" />
                            {savedOn ? 'Saved' : 'Save'}
                          </button>
                        </>
                      )
                    })()}
                  </div>
                </div>
              </Section>
            )}

            <button className="ss-locate" onClick={onUseLocation}>
              <span className="ss-tile ss-tile--accent"><LocateFixed size={18} aria-hidden="true" /></span>
              <span className="ss-row-text">
                <span className="ss-row-name">Use my location</span>
                <span className="ss-row-sub">Weather for where you are now</span>
              </span>
            </button>

            {/* One column of its own, or two, where there is width for it. */}
            <div className="ss-lists">
              {places.length > 0 && (
                <Section title="Your places">
                  {places.map((city) => {
                    const isHomeRow = home && sameCity(city, home)
                    return (
                      <Row
                        key={`${city.latitude},${city.longitude}`}
                        icon={isHomeRow ? House : Bookmark}
                        tone="place"
                        name={city.name}
                        sub={isHomeRow ? `Home · ${region(city)}` : region(city)}
                        badge={isCurrent(city) && currentBadge}
                        onSelect={() => onSelectPlace(city)}
                        onRemove={isHomeRow ? () => onRemoveHome() : () => onRemoveSaved(city)}
                        removeLabel={isHomeRow ? `Remove ${city.name} as home` : `Remove ${city.name} from saved`}
                      />
                    )
                  })}
                </Section>
              )}

              {recentList.length > 0 && (
                <Section title="Recent">
                  {recentList.map((city) => (
                    <Row
                      key={`${city.latitude},${city.longitude}`}
                      icon={Clock}
                      name={city.name}
                      sub={region(city)}
                      badge={isCurrent(city) && currentBadge}
                      onSelect={() => onSelect(city)}
                      onRemove={() => onRemoveRecent(city)}
                      removeLabel={`Remove ${city.name} from recents`}
                    />
                  ))}
                </Section>
              )}

              {places.length === 0 && recentList.length === 0 && (
                <div className="ss-empty">
                  <MapPin size={32} aria-hidden="true" />
                  <p>Search for any city to see its weather. Places you open will show up here.</p>
                </div>
              )}
            </div>

            <button className="ss-locate" onClick={onExplore}>
              <span className="ss-tile"><Compass size={18} aria-hidden="true" /></span>
              <span className="ss-row-text">
                <span className="ss-row-name">Explore</span>
                <span className="ss-row-sub">Find storms, snow and more around the world</span>
              </span>
            </button>
          </>
        )}

        {hasQuery && matches.length > 0 && (
          <Section title="Results">
            {matches.map((city) => {
              const homeHit = isHome?.(city)
              const savedHit = !homeHit && isSaved?.(city)
              return (
                <Row
                  key={`${city.latitude},${city.longitude}`}
                  icon={homeHit ? House : savedHit ? Bookmark : MapPin}
                  tone={homeHit || savedHit ? 'place' : undefined}
                  name={<Highlight text={city.name} query={query} />}
                  sub={region(city, { full: true })}
                  badge={<PlaceGlance glance={glances[placeKey(city)]} unit={unit} wait />}
                  onSelect={() => onSelect(city)}
                />
              )
            })}
          </Section>
        )}

        {hasQuery && matches.length === 0 && (
          searching ? (
            <div className="ss-status" role="status">
              <span className="spinner ss-spinner" aria-hidden="true" />
              Searching…
            </div>
          ) : (
            <div className="ss-empty" role="status">
              <SearchX size={32} aria-hidden="true" />
              <p>No cities match “{query.trim()}”. Check the spelling, or try a nearby larger city.</p>
            </div>
          )
        )}
      </div>
    </div>
  )
}
