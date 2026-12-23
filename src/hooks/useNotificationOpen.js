import { useEffect, useEffectEvent } from 'react'
import { takeNotificationOpen } from '../utils/notifications'

/**
 * Calls onOpen with the target of a tapped weather notification
 * ({ kind: 'alert' | 'rain' | 'soon' | 'tomorrow' | 'radar' | 'freeze' | 'heat' | 'wind' | 'air', lat, lon, name?, id?, event? }).
 * A tap that launched the app is waiting on mount; a tap while the app is running
 * arrives as an aleknotifyopen event (see MainActivity.onNewIntent).
 */
export function useNotificationOpen(onOpen) {
  const handle = useEffectEvent(onOpen)
  useEffect(() => {
    const pull = () => {
      const target = takeNotificationOpen()
      if (target) handle({ ...target, at: Date.now() })
    }
    pull()
    window.addEventListener('aleknotifyopen', pull)
    return () => window.removeEventListener('aleknotifyopen', pull)
  }, [])
}
