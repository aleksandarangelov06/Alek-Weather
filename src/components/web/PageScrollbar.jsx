import { useEffect, useRef } from 'react'
import './PageScrollbar.css'

const MIN = 40 // px, so a long page's thumb can still be grabbed
const EDGE = 4

/** The page's scrollbar, drawn over the sky. A browser's own takes a strip of the window that
    can only be one flat color, which shows as a bar beside the sky. Scrolling itself is still
    the browser's; this only follows it, and can be dragged. */
export function PageScrollbar() {
  const thumb = useRef(null)
  const drag = useRef(null) // { y, top }: where the pointer and the page were

  const measure = () => {
    const root = document.documentElement
    const view = root.clientHeight
    const room = view - EDGE * 2
    const size = Math.min(room, Math.max(MIN, (room * view) / root.scrollHeight))
    return { size, over: root.scrollHeight - view, travel: room - size }
  }

  useEffect(() => {
    const el = thumb.current
    const place = () => {
      const { size, over, travel } = measure()
      el.hidden = over < 2
      if (el.hidden) return
      el.style.height = `${size}px`
      el.style.transform = `translateY(${EDGE + travel * Math.min(1, Math.max(0, window.scrollY / over))}px)`
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el.parentElement)
    window.addEventListener('scroll', place, { passive: true })
    window.addEventListener('resize', place)
    return () => {
      ro.disconnect()
      window.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [])

  const end = () => { drag.current = null; delete thumb.current.dataset.dragging }
  return (
    <div
      ref={thumb}
      className="page-scrollbar"
      aria-hidden="true"
      hidden
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault() // or the drag selects the page's text
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.dataset.dragging = ''
        drag.current = { y: e.clientY, top: window.scrollY }
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const { over, travel } = measure()
        if (travel > 0) window.scrollTo({ top: drag.current.top + ((e.clientY - drag.current.y) / travel) * over, behavior: 'instant' })
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  )
}
