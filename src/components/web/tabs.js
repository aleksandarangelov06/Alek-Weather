import { useCallback, useState } from 'react'

const TAB_KEY = 'alek-weather-web-tab'

export const TABS = [
  { id: 'today',   label: 'Home'        },
  { id: 'daily',   label: 'This week'   },
  { id: 'details', label: 'Details'     },
  { id: 'radar',   label: 'Radar'       },
]

export function useWebTab() {
  const [tab, setTab] = useState(() => {
    const saved = localStorage.getItem(TAB_KEY)
    return TABS.some((t) => t.id === saved) ? saved : 'today'
  })

  const changeTab = useCallback((id) => {
    setTab(id)
    localStorage.setItem(TAB_KEY, id)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  return [tab, changeTab]
}
