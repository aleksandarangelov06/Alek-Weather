import { useEffect, useState } from 'react'
import { nearStorm } from '../utils/nearStorm'
import { fetchStormTracks } from '../utils/stormTracks'

const REFRESH_MS = 2 * 60 * 1000

/** The strong storm nearest `location` (utils/nearStorm.js), or null. `on` is false where the radar tracks none. */
export function useNearStorm({ location, now, on }) {
  const [storms, setStorms] = useState([])
  useEffect(() => {
    if (!on) return
    let gone = false
    // Without an answer the last ones stand until they're too old to trust.
    const load = () => { if (!document.hidden) fetchStormTracks().then((s) => { if (!gone) setStorms(s) }).catch(() => {}) }
    load()
    const id = setInterval(load, REFRESH_MS)
    document.addEventListener('visibilitychange', load)
    return () => { gone = true; clearInterval(id); document.removeEventListener('visibilitychange', load) }
  }, [on])
  return on ? nearStorm(storms, location, now / 1000) : null
}
