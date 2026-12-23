import { useEffect, useEffectEvent, useState } from 'react'
import { fetchWithin } from '../utils/fetchTimeout'
import { distanceKm, lastKnownFix, MAX_FIX_AGE_MS, parseFix, requestFreshFix } from '../utils/openPlace'

const PLACE_KEY = 'alek-weather-notify-location'
/** Closer than this to the last position is the same weather. */
const MOVED_KM = 5
const NAME_TIMEOUT_MS = 8000

function load() {
  try { return JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null') } catch { return null }
}

function save(place) {
  try { localStorage.setItem(PLACE_KEY, JSON.stringify(place)) } catch { /* storage off */ }
}

// The town's name, for the notification; null when it can't be had right now.
async function townAt({ latitude, longitude }) {
  try {
    const r = await fetchWithin(
      `https://api-bdc.io/data/reverse-geocode-client?latitude=${latitude.toFixed(2)}&longitude=${longitude.toFixed(2)}&localityLanguage=en`,
      NAME_TIMEOUT_MS,
    )
    if (!r.ok) return null
    const d = await r.json()
    return d.city || d.locality || d.principalSubdivision || null
  } catch { return null }
}

/**
 * Where the phone is, for "Location: Current" in Settings > Notifications (Android app). Read when the app
 * opens and each time it comes back; with the app closed the last position stands, so the
 * app never needs location in the background. Null until there is a position.
 */
export function useNotifyLocation(on) {
  const [place, setPlace] = useState(load)

  const onFix = useEffectEvent(async (fix) => {
    if (!fix || (fix.at != null && Date.now() - fix.at > MAX_FIX_AGE_MS)) return
    const near = place && distanceKm(place, fix) < MOVED_KM
    if (near && place.name) return
    const spot = near ? place : { latitude: fix.latitude, longitude: fix.longitude, name: null }
    if (!near) { setPlace(spot); save(spot) }
    const name = await townAt(spot)
    if (!name) return
    const named = { ...spot, name }
    // A newer position may have come in while the name was loading.
    setPlace((now) => {
      if (now?.latitude !== spot.latitude || now?.longitude !== spot.longitude) return now
      save(named)
      return named
    })
  })

  useEffect(() => {
    if (!on) return
    const listen = (e) => onFix(parseFix(e.detail))
    const look = () => {
      if (document.hidden) return
      onFix(lastKnownFix())
      requestFreshFix()
    }
    window.addEventListener('aleklocation', listen)
    document.addEventListener('visibilitychange', look)
    look()
    return () => {
      window.removeEventListener('aleklocation', listen)
      document.removeEventListener('visibilitychange', look)
    }
  }, [on])

  return on ? place : null
}
