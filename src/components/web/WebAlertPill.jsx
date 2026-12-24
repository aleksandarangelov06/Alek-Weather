import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, RefreshCw, TriangleAlert } from 'lucide-react'
import { alertIcon } from '../alertIcon'
import { AlertModal } from '../WeatherAlerts'
import { resolveStyle } from '../../utils/alertStyle'
import { sortAlerts } from '../../utils/stormCenter'
import { useHeaderSlot } from './useHeaderSlot'
import './MapHome.css'
import './WebPlaceCard.css'

// The room a pill needs to show its text whole, on two lines at most. With less,
// only the icon stays, rather than a name missing its Warning or Watch.
function roomFor(text, more) {
  const words = text.split(' ')
  let longest = text.length
  for (let i = 1; i < words.length; i++) {
    longest = Math.min(longest, Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length))
  }
  return (more ? 114 : 62) + longest * 8
}

// The name, or a shorter one that fits where the whole doesn't; null when neither does. How bad
// it is (Severe, Warning, Watch) always stays. The menu and the alert itself have it in full.
function nameFor(text, more, room) {
  const short = text.replace(/^Special (?=Weather)/i, '').replace(/Thunderstorm/i, 'Storm')
    .replace(/^(?:Coastal|Lakeshore|River|Areal|Small Stream) (?=Flood)/i, '')
  return [text, short].find((t) => room >= roomFor(t, more)) ?? null
}

const eventName = (a) => (a.properties?.event ?? '').trim() || 'Weather alert'
const isWarning = (a) => /warning$/i.test(eventName(a))

function Pill({ alerts, leaving, onOpen }) {
  const rootRef = useRef(null)
  const room = useHeaderSlot(rootRef, 'left', 300)
  const [menu, setMenu] = useState(false)
  const top = alerts[0]
  const more = alerts.length - 1
  const name = nameFor(eventName(top), more > 0, room)
  const small = !name
  const open = menu && more > 0 && !leaving

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setMenu(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setMenu(false)
      rootRef.current?.querySelector('.wal-card')?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div
      className={`wal${small ? ' wal--icon' : ''}${isWarning(top) ? ' wal--warning' : ''}${open ? ' is-open' : ''}${leaving ? ' is-leaving' : ''}`}
      style={{ '--wal': resolveStyle(top.properties).color }}
      ref={rootRef}
      inert={leaving}
      data-map-keys="off"
    >
      <button
        type="button"
        className="aw-glass wal-card"
        onClick={() => (more ? setMenu(!open) : onOpen(top))}
        aria-expanded={more ? open : undefined}
        aria-controls={more ? 'wal-menu' : undefined}
        aria-label={more ? `${eventName(top)} and ${more} more. Show all alerts` : `${eventName(top)}. Open alert details`}
        title={eventName(top)}
      >
        <TriangleAlert size={20} strokeWidth={2.2} className="wal-icon" aria-hidden="true" />
        <span className="wal-name" aria-hidden="true">{name}</span>
        {more > 0 && <span className="wal-more" aria-hidden="true">+{more}</span>}
        {more > 0 && <ChevronDown size={16} className="wal-chev" aria-hidden="true" />}
      </button>

      {open && (
        <div className="aw-glass wp-menu wal-menu" id="wal-menu" role="group" aria-label="Weather alerts">
          <p className="wp-kicker">Alerts here</p>
          <ul className="wp-places">
            {alerts.map((a, i) => {
              const Icon = alertIcon(eventName(a))
              return (<li key={a.id ?? i}>
                <button
                  type="button"
                  className="wm-toggle wal-row"
                  style={{ '--wal': resolveStyle(a.properties).color }}
                  onClick={() => { setMenu(false); onOpen(a) }}
                >
                  <Icon size={16} className="wal-icon" aria-hidden="true" />
                  <span className="wal-row-name">{eventName(a)}</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>)
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

const FAILED = 'Couldn’t check alerts'

// In place of the alerts when their service didn't answer: a click asks again.
function FailedPill({ leaving, onRetry, retrying }) {
  const rootRef = useRef(null)
  const room = useHeaderSlot(rootRef, 'left', 300)
  return (
    <div
      className={`wal wal--failed${room < roomFor(FAILED, false) ? ' wal--icon' : ''}${leaving ? ' is-leaving' : ''}`}
      ref={rootRef}
      inert={leaving}
      data-map-keys="off"
    >
      <button
        type="button"
        className="aw-glass wal-card"
        onClick={onRetry}
        disabled={retrying}
        aria-label={`${FAILED}. Try again`}
        title="Try again"
      >
        <RefreshCw size={18} className={`wal-icon${retrying ? ' wp-spin' : ''}`} aria-hidden="true" />
        <span className="wal-name" aria-hidden="true">{FAILED}</span>
      </button>
    </div>
  )
}

const NONE = [] // stands for the failed check in `held`

/** The alerts in effect for the place on show, by name, beside the logo on
    every page. Nothing there when there are none, and a note to try again when
    the check failed. A click opens the alert, or the list when there are
    several. It bounces out when the last one ends. */
export function WebAlertPill({ show, alerts, failed = false, onRetry, retrying = false, location, timezone }) {
  const sorted = useMemo(() => sortAlerts(alerts), [alerts])
  const now = !show ? null : sorted.length ? sorted : failed ? NONE : null
  const live = !!now
  // What it last said, kept while it leaves.
  const [held, setHeld] = useState(null)
  if (now && held !== now) setHeld(now)
  const shown = now ?? held
  const [opened, setOpened] = useState(null)

  return (
    <>
      {shown && (
        <div
          className="wp-hold"
          onAnimationEnd={(e) => { if (!live && e.animationName === 'wal-out') setHeld(null) }}
        >
          {shown === NONE
            ? <FailedPill leaving={!live} onRetry={onRetry} retrying={retrying} />
            : <Pill alerts={shown} leaving={!live} onOpen={setOpened} />}
        </div>
      )}
      {opened && createPortal(
        <AlertModal alert={opened} location={location} timezone={timezone} onClose={() => setOpened(null)} />,
        document.getElementById('alert-portal-root') ?? document.body
      )}
    </>
  )
}
