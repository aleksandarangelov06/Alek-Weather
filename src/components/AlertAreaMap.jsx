import { createElement, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { resolveStyle } from '../utils/alertStyle'
import { alertEnd, alertUntil } from '../utils/alertTime'
import { alertIcon } from './alertIcon'
import { lockScroll } from '../utils/scrollLock'
import { cardOf, canShrink, growPage, openerOf, PAGE_OUT_MS, shrinkPage } from '../utils/growPage'
import { pictureOf } from '../utils/mapPicture'
import { useAlertAreaMap } from '../hooks/useAlertAreaMap'
import { useLanded } from '../hooks/useGrow'

function areaSummary(areaDesc) {
  if (!areaDesc) return null
  const parts = areaDesc.split(';').map(s => s.trim()).filter(Boolean)
  if (parts.length <= 3) return parts.join(', ')
  return `${parts.slice(0, 3).join(', ')} and ${parts.length - 3} more`
}

// The small map's picture, over the full one.
function layPicture(page, card) {
  const pic = pictureOf(card, { width: page.offsetWidth, height: page.offsetHeight })
  if (pic) page.querySelector('.alert-map').after(pic.el)
  return pic
}

export function AlertAreaMap({ alert, location, timezone, onClose }) {
  const pageRef = useRef(null)
  const landed = useLanded(pageRef)
  const { ref: mapRef, map: mapInst, area, whole } = useAlertAreaMap({ alert, location, ready: landed })

  const props = alert.properties
  const cfg   = resolveStyle(props)

  // Out of the small map or the button that opened it, and back into it.
  const leaving = useRef(0)
  const picture = useRef(null)
  useLayoutEffect(() => {
    const page = pageRef.current
    const pic = layPicture(page, openerOf(page))
    picture.current = pic?.el
    growPage(page, { picture: pic })
    return () => pic?.el.remove()
  }, [])
  // The small map's picture stays until the real one has faded in under it.
  useEffect(() => {
    if (!whole || !picture.current) return
    const el = picture.current
    const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease-out', fill: 'forwards' })
    fade.onfinish = () => el.remove()
  }, [whole])
  const leave = useEffectEvent(() => {
    if (leaving.current) return
    if (!canShrink(pageRef.current)) { onClose(); return }
    const page = pageRef.current
    picture.current?.remove()
    shrinkPage(page, { picture: layPicture(page, cardOf(page)) ?? true })
    leaving.current = setTimeout(onClose, PAGE_OUT_MS)
  })
  useEffect(() => () => clearTimeout(leaving.current), [])

  useEffect(() => {
    const unlock = lockScroll()
    history.pushState({ overlay: 'alertMap' }, '')
    const onPop = () => leave()
    const onKey = (e) => {
      if (e.key === 'Escape') { history.back(); return }
      if (e.key === 'ArrowUp')   { e.preventDefault(); mapInst.current?.zoomIn() }
      if (e.key === 'ArrowDown') { e.preventDefault(); mapInst.current?.zoomOut() }
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      unlock()
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
    }
  }, [mapInst])

  const [now] = useState(() => Date.now())
  const until = alertUntil(alertEnd(props), timezone, now, props.onset ?? props.effective)
  const summary = areaSummary(props.areaDesc)
  const note = {
    loading: 'Loading affected area…',
    empty: 'This alert doesn’t include a mapped area.',
    failed: 'The affected area couldn’t be loaded.',
    drawn: area.drawn < area.zones ? `Showing ${area.drawn} of ${area.zones} affected zones` : null,
  }[area.status]

  return (
    <div ref={pageRef} className="alert-map-overlay" style={{ '--alert-color': cfg.color }} role="dialog" aria-modal="true" aria-label={`Area of the ${props.event}`}>
      <div ref={mapRef} className={`alert-map${whole ? ' alert-map--in' : ''}`} />
      <button type="button" className="alert-map-glass alert-map-back" onClick={() => history.back()} aria-label="Back">
        <ArrowLeft size={20} />
      </button>
      <div className="alert-map-glass alert-map-plate">
        <span className="alert-map-icon" aria-hidden="true">{createElement(alertIcon(props.event), { size: 24 })}</span>
        <div>
          <h2>{props.event}</h2>
          {until && <p className="alert-map-until">{until}</p>}
          {summary && <p>{summary}</p>}
          {note && <p role="status">{note}</p>}
        </div>
      </div>
    </div>
  )
}
