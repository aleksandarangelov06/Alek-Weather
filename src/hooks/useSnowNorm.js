import { useEffect, useState } from 'react'
import { loadSnowNorm, storedSnowNorm } from '../utils/climate'

/** Inches of snow in a usual winter at `location`, or null until it's known. Only looked up while `on`. */
export function useSnowNorm({ location, on }) {
  const { latitude, longitude } = location
  const key = on ? `${latitude},${longitude}` : null
  const [found, setFound] = useState({ key: null, inches: null })
  useEffect(() => {
    if (!key) return
    let gone = false
    // Without it the guess goes by a middling winter.
    loadSnowNorm({ latitude, longitude }).then((inches) => { if (!gone) setFound({ key, inches }) }).catch(() => {})
    return () => { gone = true }
  }, [key, latitude, longitude])
  return found.key === key ? found.inches : on ? storedSnowNorm({ latitude, longitude }) : null
}
