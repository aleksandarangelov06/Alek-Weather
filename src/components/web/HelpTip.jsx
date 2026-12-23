import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EyeOff, X } from 'lucide-react'
import { HELP_TOPICS, hideHelpGuide, takeHelpTip, useHelpGuide } from '../../utils/helpTips'
import { AlertsArt, LayersArt, PlaceArt, RadarArt } from './HelpArt'
import './HelpTip.css'

// What the ? explains, a topic at a time.
const TOPICS = {
  radar: {
    body: 'Live radar around your place. Drag to look around and scroll to zoom. Right-click or hold any spot to see the place there and open its forecast. Press play to loop the last few hours and see where rain and storms are headed. Frames past Now show where they are expected next.',
    keys: [['Space', 'play or pause'], ['← →', 'step through time'], ['↑ ↓', 'zoom']],
    Art: RadarArt,
  },
  layers: {
    body: 'Turn on Radar sites in Layers to label each National Weather Service radar on the map, like KLWX. On Automatic, the map changes to the nearest radar as you move it, named in Layers. Click any site to lock the map onto that radar instead. Click the X in Layers to go back to automatic. Layers also shows alert areas on the map and the Storm Prediction Center’s severe storm outlook for the next three days.',
    keys: [],
    Art: LayersArt,
  },
  alerts: {
    body: 'When a weather alert is in effect for the place you’re looking at, its name appears beside the logo at the top left of every page. Click it to read what the National Weather Service says and what to do. If there is more than one, click to pick from the list. If the alerts can’t be checked, it says so there, and a click tries again.',
    keys: [],
    Art: AlertsArt,
  },
  place: {
    body: 'The place you are looking at, when its forecast was last updated, and the temperature there now. Click it to make this place Home, save it, refresh the forecast, or switch to one of your saved and recent places.',
    keys: [],
    Art: PlaceArt,
  },
}

const TITLES = Object.fromEntries(HELP_TOPICS.map((h) => [h.id, h.title]))
// Opened from Settings, a card waits for Home to finish arriving first.
const SETTLE_MS = 450

const GAP = 10
const EDGE = 12

// The ? that opens a card explaining the page, with a tab for each part of it.
export function HelpTip({ className = '' }) {
  const [topic, setTopic] = useState(HELP_TOPICS[0].id)
  const t = { ...TOPICS[topic], title: TITLES[topic] }
  const { hidden, pending } = useHelpGuide()
  const id = useId()
  const btnRef = useRef(null)
  const cardRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)

  const show = () => {
    setOpen(true)
    setPos(null)
  }
  const toggle = (e) => {
    e.stopPropagation()
    if (open) setOpen(false)
    else show()
  }

  // Asked for from Settings ("Show" under Quick guides).
  useEffect(() => {
    if (!pending) return
    const t = setTimeout(() => { if (takeHelpTip(pending)) { setTopic(pending); show() } }, SETTLE_MS)
    return () => clearTimeout(t)
  }, [pending])

  const dismiss = () => {
    setOpen(false)
    hideHelpGuide()
  }

  // Beside the ?: below it if there's room, above if not, and inside the window.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const b = btnRef.current?.getBoundingClientRect()
      const card = cardRef.current
      if (!b || !card) return
      const w = card.offsetWidth
      const h = card.offsetHeight
      const vw = window.innerWidth
      const vh = window.innerHeight
      const below = b.bottom + GAP + h <= vh - EDGE || b.top - GAP - h < EDGE
      const top = below ? Math.min(b.bottom + GAP, vh - EDGE - h) : b.top - GAP - h
      const left = Math.min(Math.max(b.left + b.width / 2 - w / 2, EDGE), vw - EDGE - w)
      setPos({ top: Math.max(EDGE, top), left, below, arrow: b.left + b.width / 2 - left })
    }
    place()
    // Once more after the page around it settles (Home sliding in, say).
    const late = setTimeout(place, 300)
    window.addEventListener('resize', place)
    return () => {
      clearTimeout(late)
      window.removeEventListener('resize', place)
    }
  }, [open, topic])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      // Esc closes this and nothing under it.
      e.preventDefault()
      e.stopImmediatePropagation()
      setOpen(false)
      btnRef.current?.focus()
    }
    const onDown = (e) => {
      if (cardRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return
      setOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onDown, true)
    }
  }, [open])

  if (hidden) return null
  const Art = t.Art

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`ht-btn${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        onClick={toggle}
        onPointerDown={(e) => e.stopPropagation()}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label="How this page works"
        title="How this works"
      >
        ?
      </button>
      {open && createPortal(
        <div
          ref={cardRef}
          id={id}
          className={`ht-card${pos ? ' is-placed' : ''}${pos && !pos.below ? ' ht-card--above' : ''}`}
          style={pos ? { top: pos.top, left: pos.left, '--ht-arrow': `${pos.arrow}px` } : undefined}
          role="dialog"
          aria-label={t.title}
          data-map-keys="off"
        >
          <div className="ht-tabs" role="group" aria-label="Help topics">
            {HELP_TOPICS.map((h) => (
              <button
                key={h.id}
                type="button"
                className={h.id === topic ? 'is-on' : undefined}
                aria-pressed={h.id === topic}
                onClick={() => setTopic(h.id)}
              >
                {h.short}
              </button>
            ))}
          </div>
          <div className="ht-art" aria-hidden="true"><Art /></div>
          <div className="ht-copy">
            <h3 className="ht-title">{t.title}</h3>
            <p className="ht-body">{t.body}</p>
            {t.keys.length > 0 && (
              <ul className="ht-keys">
                {t.keys.map(([k, what]) => (
                  <li key={k}><kbd>{k}</kbd><span>{what}</span></li>
                ))}
              </ul>
            )}
          </div>
          <div className="ht-foot">
            <button type="button" className="ht-hide" onClick={dismiss}>
              <EyeOff size={14} aria-hidden="true" />
              Hide the ? button
            </button>
            <span className="ht-foot-note">Bring it back in Settings, under App &amp; About.</span>
          </div>
          <button type="button" className="ht-close" onClick={() => { setOpen(false); btnRef.current?.focus() }} aria-label="Close">
            <X size={16} />
          </button>
        </div>,
        document.body,
      )}
    </>
  )
}
