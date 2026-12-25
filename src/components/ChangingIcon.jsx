import { useEffect, useState } from 'react'
import { SWAP_MS, sharesCloud } from '../utils/iconSwap'
import { WeatherIcon } from './WeatherIcon'

/**
 * A WeatherIcon that turns into the next one when `id` changes. The icon showing always comes
 * first; the one leaving lies over it for a moment. Its parent has to be positioned.
 */
export function ChangingIcon({ id, alt = '' }) {
  const [icon, setIcon] = useState({ id, from: null })
  if (icon.id !== id) setIcon({ id, from: icon.id })
  const { from } = icon

  useEffect(() => {
    if (!from) return
    const t = setTimeout(() => setIcon((now) => ({ ...now, from: null })), SWAP_MS)
    return () => clearTimeout(t)
  }, [id, from])

  // Keyed, so the one leaving is the same element as before and carries on mid-motion.
  return [
    <WeatherIcon key={id} id={id} alt={alt} className={from && !sharesCloud(from, id) ? 'icon-arriving' : ''} />,
    from && from !== id && <WeatherIcon key={from} id={from} className="icon-leaving" />,
  ]
}
