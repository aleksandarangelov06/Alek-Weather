import { useEffect, useEffectEvent } from 'react'
import { closeOverlays } from '../utils/closeOverlays'
import { takeNotificationOpen } from '../utils/notifications'

/**
 * Calls onOpen with the target of a tapped weather notification
 * ({ kind: 'alert' | 'rain' | 'soon' | 'tomorrow' | 'radar' | 'freeze' | 'heat' | 'wind' | 'air', lat, lon, name?, id?, event? }).
 * A tap that launched the app is waiting on mount; a tap while the app is running
 * arrives as an aleknotifyopen event (see MainActivity.onNewIntent), and first closes
 * whatever is open over the forecast, so the target isn't behind it or closed along with it.
 * An alert's target carries the alert itself (`alert`), since the page may not have it yet.
 */
export function useNotificationOpen(onOpen) {
  const handle = useEffectEvent(onOpen)
  useEffect(() => {
    let live = true
    const open = (target) => handle({ ...target, at: Date.now() })
    const atLaunch = takeNotificationOpen()
    if (atLaunch) open(atLaunch)
    const onTap = async () => {
      const target = takeNotificationOpen()
      if (!target) return
      await closeOverlays()
      if (live) open(target)
    }
    window.addEventListener('aleknotifyopen', onTap)
    return () => { live = false; window.removeEventListener('aleknotifyopen', onTap) }
  }, [])
}
