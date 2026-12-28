import { useEffect, useState } from 'react'
import { widgetsHeldBack } from '../utils/notifications'

/** Whether the phone's battery saving may stop the widgets. Asked again on the way back from its settings. */
export function useWidgetsHeldBack() {
  const [held, setHeld] = useState(widgetsHeldBack)
  useEffect(() => {
    const check = () => { if (!document.hidden) setHeld(widgetsHeldBack()) }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
  return held
}
