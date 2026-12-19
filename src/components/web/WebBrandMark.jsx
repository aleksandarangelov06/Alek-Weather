import { useRef, useState } from 'react'
import { useHeaderSlot } from './useHeaderSlot'
import { HelpTip } from './HelpTip'
import './WebPlaceCard.css'

// Below this much room right of the tab bar the name goes and the logo stays;
// below the next, the mark steps aside altogether.
const ROOM_FULL = 196
const ROOM_LOGO = 56

// The sky on show (App's skyClass, without "sky-") as the logo's weather.
const FX = {
  'clear-day': 'sun',
  'partly-day': 'sun',
  'clear-night': 'stars',
  'partly-night': 'stars',
  'overcast-day': 'cloud',
  'overcast-night': 'cloud',
  fog: 'fog',
  'rain-day': 'rain',
  'rain-night': 'rain',
  'snow-day': 'snow',
  'snow-night': 'snow',
  storm: 'storm',
}
// How many drops, flakes, stars or bands each draws.
const PARTS = { sun: 1, stars: 4, cloud: 1, fog: 2, rain: 6, snow: 6, storm: 6 }

// Alek Weather, at the top right of every page, level with the tab bar, and
// the way back to Home. It wears the weather on show: the sun logo by day and
// the moon by night, with rain, snow, lightning, fog, cloud, sun or stars
// moving round it (unless weather effects are off).
// An alert in effect here lights it in the alert's color (red for a warning,
// orange for a watch, yellow for an advisory), pulsing faster for a warning.
export function WebBrandMark({
  onClick, disabled = false, sky = null, night = null, animate = true,
  alertColor = null, alertName = null, alertUrgent = false,
}) {
  const ref = useRef(null)
  const room = useHeaderSlot(ref, 'right', ROOM_FULL)
  const size = room >= ROOM_FULL ? 'full' : room >= ROOM_LOGO ? 'logo' : 'none'
  const base = import.meta.env.BASE_URL
  // Each click turns the logo once round; the count restarts the turn.
  const [spins, setSpins] = useState(0)
  const [spinning, setSpinning] = useState(false)

  const fx = animate && sky ? FX[sky] ?? null : null
  // With a forecast, the logo follows day and night there; without, the theme.
  const time = night == null ? '' : night ? ' wb--night' : ' wb--day'

  return (
    <div
      className={`wb wb--${size}${time}${fx ? ` wb--${fx}` : ''}${alertColor ? ` wb--alert${alertUrgent ? ' wb--urgent' : ''}` : ''}`}
      ref={ref}
      style={alertColor ? { '--wb-alert': alertColor } : undefined}
    >
      <button
        type="button"
        className="aw-glass wb-card"
        onClick={(e) => { setSpins((n) => n + 1); setSpinning(true); onClick?.(e) }}
        disabled={disabled}
        aria-label={alertName ? `Alek Weather. ${alertName} in effect. Go to Home` : 'Alek Weather. Go to Home'}
        title={alertName ? `${alertName} in effect` : 'Home'}
      >
        <span
          key={spins}
          className={`wb-logo${spinning ? ' is-spin' : ''}`}
          aria-hidden="true"
          onAnimationEnd={(e) => { if (e.animationName === 'wb-spin') setSpinning(false) }}
        >
          <img src={`${base}logo-light-header.svg`} alt="" className="wb-img wb-img--sun" />
          <img src={`${base}logo-dark-header.svg`} alt="" className="wb-img wb-img--moon" />
          {fx && (
            <span className="wb-fx">
              {Array.from({ length: PARTS[fx] }, (_, i) => <i key={i} style={{ '--i': i }} />)}
            </span>
          )}
        </span>
        <span className="wb-name" aria-hidden="true"><b>Alek</b> Weather</span>
      </button>
      <HelpTip topic="logo" className="ht-btn--corner" />
    </div>
  )
}
