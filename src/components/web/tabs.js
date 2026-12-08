import { useCallback, useState } from 'react'
import { tabFromUrl } from '../../utils/pageUrl'

const TAB_KEY = 'alek-weather-web-tab'

export const TABS = [
  { id: 'today',   label: 'Home'        },
  { id: 'daily',   label: 'This week'   },
  { id: 'details', label: 'Details'     },
  { id: 'radar',   label: 'Radar'       },
]

// The tab named in the address wins; with none, the one used last.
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
