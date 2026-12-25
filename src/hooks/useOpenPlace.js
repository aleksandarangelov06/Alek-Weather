import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { samePlace } from '../utils/notifications'
import {
  canOpenToNearest, chooseOpenPlace, lastKnownFix, loadAutoPlace, parseFix, requestFreshFix, saveAutoPlace,
} from '../utils/openPlace'

/** Back after this long away counts as opening the app again. */
const RESUME_AFTER_MS = 15 * 60 * 1000
/** A fresh fix may move the app only this soon after it opened (or came back). */
const SWITCH_WINDOW_MS = 20 * 1000
/** A notification's tap reaches the page just before it hears that the app is back. */
const STOP_HOLDS_MS = 5 * 1000

/**
 * "Open to: Nearest saved place" while the app runs. App.jsx picks the first place from
 * the last known position before anything draws; this checks a fresh fix at launch and
 * whenever the app comes back after a while, and moves to the nearer saved place, but
 * only while the person is still on the place the app was showing (no searching or
 * picking another place meanwhile) and nothing is open over the forecast.
 *
 * Returns the place notifications should follow, and stopAutoSwitch() for anything that
 * chooses a place itself (a tapped notification).
 */
export function useOpenPlace({ openTo, home, cities, location, launch, fetchWeather, busy }) {
  const [autoPlace, setAutoPlace] = useState(() => (openTo === 'nearest' && launch.byFix ? launch.place : loadAutoPlace()))
  // A place opened from a link stays put: the window to move off it is already shut.
  const anchor = useRef({ place: launch.place, until: launch.linked ? 0 : launch.at + SWITCH_WINDOW_MS })

  const stoppedAt = useRef(0)

  useEffect(() => { saveAutoPlace(autoPlace) }, [autoPlace])

  const decide = useEffectEvent((fix) => {
    if (!fix) return
    const target = chooseOpenPlace({ openTo, fix, home, cities })
    if (!target) return
    setAutoPlace(prev => (samePlace(prev, target) ? prev : target))
    const a = anchor.current
    const shown = location ?? a.place
    if (busy || Date.now() > a.until || !samePlace(shown, a.place) || samePlace(target, shown)) return
    a.place = target
    fetchWeather(target)
  })

  const resume = useEffectEvent(() => {
    const stopped = Date.now() - stoppedAt.current < STOP_HOLDS_MS
    anchor.current = { place: location, until: stopped ? 0 : Date.now() + SWITCH_WINDOW_MS }
    decide(lastKnownFix())
    requestFreshFix()
  })

  useEffect(() => {
    if (openTo !== 'nearest' || !canOpenToNearest()) return
    let hiddenAt = null
    const onFix = (e) => decide(parseFix(e.detail))
    const onVisibility = () => {
      if (document.hidden) { hiddenAt = Date.now(); return }
      if (hiddenAt != null && Date.now() - hiddenAt >= RESUME_AFTER_MS) resume()
      hiddenAt = null
    }
    window.addEventListener('aleklocation', onFix)
    document.addEventListener('visibilitychange', onVisibility)
    // At launch this matches the place already chosen; turned on later, it sets what
    // notifications follow straight away. Reads the phone's position (outside React).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    decide(lastKnownFix())
    requestFreshFix()
    return () => {
      window.removeEventListener('aleklocation', onFix)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [openTo])

  const stopAutoSwitch = useCallback(() => {
    anchor.current.until = 0
    stoppedAt.current = Date.now()
  }, [])

  return { autoPlace, stopAutoSwitch }
}
