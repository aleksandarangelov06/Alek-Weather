import { useCallback, useEffect, useRef, useState } from 'react'

const OVERLAY_OUT_MS = 160

/**
 * Which card is open over the page, as { id, n, day? }, and its way out. `openRequest` ({ id, n })
 * opens one from elsewhere. Esc closes it while the page is `active`.
 */
export function useForecastOverlay({ active, openRequest = null }) {
  const [overlay, setOverlay] = useState(null)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(0)
  const openOverlay = useCallback((id, extra = {}) => {
    clearTimeout(closeTimer.current)
    setClosing(false)
    setOverlay((o) => ({ id, n: (o?.n ?? 0) + 1, ...extra }))
  }, [])
  const closeOverlay = useCallback(() => {
    if (!overlay || closing) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setOverlay(null); return }
    setClosing(true)
    closeTimer.current = setTimeout(() => { setOverlay(null); setClosing(false) }, OVERLAY_OUT_MS)
  }, [overlay, closing])
  const dropOverlay = () => { setOverlay(null); setClosing(false) }
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  // A card asked for from elsewhere (the Storm Center's 10-day link) opens on arrival.
  const [seenRequest, setSeenRequest] = useState(null)
  if (openRequest !== seenRequest) {
    setSeenRequest(openRequest)
    if (openRequest) setOverlay((o) => ({ id: openRequest.id, n: (o?.n ?? 0) + 1 }))
  }

  useEffect(() => {
    if (!overlay || !active) return
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      closeOverlay()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [overlay, active, closeOverlay])

  return { overlay, closing, openOverlay, closeOverlay, dropOverlay }
}
