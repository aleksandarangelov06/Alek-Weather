import { ChevronRight, Search, X } from 'lucide-react'
import { searchSettings } from '../../utils/settingsSearch'
import { SUB_VIEW_TITLES } from './settingsData'

/** The search field. `focused`: ready to type in as it opens, unless it's come back to with a
    search in it. */
export function SettingsSearchField({ query, onQuery, onEnter, focused = true }) {
  return (
    <label className="search-bar settings-search">
      <Search size={18} className="search-icon" aria-hidden="true" />
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        placeholder="Search settings"
        aria-label="Search settings"
        value={query}
        autoFocus={focused && !query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.currentTarget.blur(); onEnter() }
          // Clears the search; with nothing typed, Escape does what it does elsewhere.
          if (e.key === 'Escape' && query) { e.stopPropagation(); onQuery('') }
        }}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
      />
      {query && (
        <button type="button" className="clear-btn settings-search-clear" onClick={() => onQuery('')} aria-label="Clear search">
          <X size={16} />
        </button>
      )}
    </label>
  )
}

/** The settings that match, each with the page it's on: `titles` names the pages. */
export function SettingsResults({ index, query, onPick, titles = SUB_VIEW_TITLES }) {
  const found = searchSettings(index, query)
  if (!found.length) return <p className="settings-search-none" role="status">No settings match “{query.trim()}”</p>
  return (
    <div className="card settings-card">
      {found.map((entry) => {
        const page = titles[entry.view] ?? entry.fold
        return (
          <button key={`${entry.view}-${entry.label}`} type="button" className="settings-row about-row" onClick={() => onPick(entry)}>
            <span className="settings-row-label">{entry.label}</span>
            {page && page !== entry.label && <span className="settings-row-value">{page}</span>}
            <ChevronRight size={16} className="about-chevron" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}
