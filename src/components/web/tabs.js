import { useCallback, useState } from 'react'
import { tabFromUrl } from '../../utils/pageUrl'

const TAB_KEY = 'alek-weather-web-tab'

export const TABS = [
  { id: 'today', label: 'Home' },
]

// The full map, beside Home in the Forecast layout. In the Map layout, Home is the map.
export const RADAR_TAB = { id: 'radar', label: 'Radar' }

// Places by their weather: a page of its own (ExplorePage), with no address.
export const EXPLORE_TAB = { id: 'explore', label: 'Explore' }

// Not one of TABS: Home's other view, not a tab with an address of its own.
export const STORM_TAB = 'storm'

// The tab named in the address wins; with none, the one used last. Radar isn't kept that way:
// without a link to it, the app opens on Home.
export function useWebTab() {
  const [tab, setTab] = useState(() => {
    const linked = tabFromUrl()
    if (linked) return linked
    let saved = null
    try { saved = localStorage.getItem(TAB_KEY) } catch { /* storage off */ }
    return TABS.some((t) => t.id === saved) ? saved : 'today'
  })

  const changeTab = useCallback((id) => {
    setTab(id)
    try { localStorage.setItem(TAB_KEY, id) } catch { /* storage off */ }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  return [tab, changeTab]
}
