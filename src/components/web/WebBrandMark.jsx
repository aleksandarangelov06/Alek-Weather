import { useRef, useState } from 'react'
import { useHeaderSlot } from './useHeaderSlot'
import './WebPlaceCard.css'

// Room left of the tab bar for the logo and its name, for the logo and an alert
// at its smallest, and for the logo alone. With less, each steps aside in turn.
const ROOM_NAME = 172
const ROOM_ALERT = 131
const ROOM_LOGO = 44

// The Alek Weather logo, at the top left of every page, and the way back to
// Home. Only the brand: it holds still and says nothing about the weather, but
// it is the sun by day and the moon by night in the place on show. An alert
// beside it (WebAlertPill) takes the place of its name.
export function WebBrandMark({ onClick, disabled = false, night = null }) {
  const ref = useRef(null)
  const room = useHeaderSlot(ref, 'left', ROOM_NAME)
  const base = import.meta.env.BASE_URL
  // Each click turns the logo once round; the count restarts the turn.
  const [spins, setSpins] = useState(0)

  // With a forecast, the logo follows day and night there; without, the theme.
  const time = night == null ? '' : night ? ' wb--night' : ' wb--day'

  const size = room < ROOM_LOGO ? ' wb--none' : room < ROOM_ALERT ? ' wb--tight' : room < ROOM_NAME ? ' wb--logo' : ''

  return (
    <div className={`wb${size}${time}`} ref={ref}>
      <button
        type="button"
        className="wb-btn"
        onClick={(e) => { setSpins((n) => n + 1); onClick?.(e) }}
        disabled={disabled}
        aria-label="Alek Weather. Go to Home"
        title="Home"
      >
        <span key={spins} className={`wb-logo${spins ? ' is-spin' : ''}`} aria-hidden="true">
          <img src={`${base}logo-light-header.svg`} alt="" className="wb-img wb-img--sun" />
          <img src={`${base}logo-dark-header.svg`} alt="" className="wb-img wb-img--moon" />
        </span>
        <span className="wb-name" aria-hidden="true"><b>Alek</b> Weather</span>
      </button>
    </div>
  )
}
