import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, LayoutGrid } from 'lucide-react'
import { leaveCover, useCoverHistory } from '../utils/detailCover'
import { bounceFrom } from '../utils/tactilePress'
import { blockMeta } from './blockMeta'

const GAP = 10
const TOP_ROOM = 72
const EDGE = 4

// Above the card if there's room, else below it, else by the finger on a card that fills the screen.
function menuTop(card, y, height) {
  const lowest = window.innerHeight - height - 24
  if (card.top - GAP - height >= TOP_ROOM) return card.top - GAP - height
  if (card.top + card.height + GAP <= lowest) return card.top + card.height + GAP
  return Math.min(lowest, Math.max(TOP_ROOM, y - height - 28))
}

/** A forecast card's menu, from holding it (see useCardArrange). It looks like the start screen's. */
export function CardMenu({ menu, onClose, canStep, onStep, onEditTiles }) {
  const { id, card, x, y, held, from } = menu
  const ref = useRef(null)
  const light = useRef(null)
  const [top, setTop] = useState(null)
  // Back closes it. Not while the finger is down: it may be about to drag the card instead.
  const close = useCoverHistory(!held, onClose)
  const run = (action) => leaveCover(close, () => requestAnimationFrame(() => requestAnimationFrame(action)))

  useLayoutEffect(() => {
    setTop(menuTop(card, y, ref.current.offsetHeight))
  }, [card, y])

  useLayoutEffect(() => { bounceFrom(light.current, from) }, [from])

  const onKey = useEffectEvent((e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...ref.current.querySelectorAll('button')]
    const at = items.indexOf(document.activeElement)
    const next = e.key === 'ArrowDown' ? at + 1 : (at < 0 ? items.length : at) - 1
    items[(next + items.length) % items.length]?.focus()
  })
  const onResize = useEffectEvent(() => close())
  useEffect(() => {
    if (held) return
    const was = document.activeElement
    // The menu, not its first item, which would show the keyboard's ring after a touch.
    ref.current.focus({ preventScroll: true })
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      was?.focus?.({ preventScroll: true })
    }
  }, [held])

  // The header steps back too (12-aqi-about.css).
  useEffect(() => {
    const root = document.documentElement
    root.toggleAttribute('data-card-menu', true)
    return () => root.removeAttribute('data-card-menu')
  }, [])

  const { label } = blockMeta(id)
  const end = x > card.left + card.width / 2
  const side = end
    ? { right: Math.max(EDGE, document.documentElement.clientWidth - card.left - card.width) }
    : { left: Math.max(EDGE, card.left) }

  return createPortal(
    <div className={`card-menu${held ? ' card-menu--held' : ''}`} onClick={(e) => { if (!e.target.closest('.splash-menu')) close() }} onContextMenu={(e) => e.preventDefault()}>
      {/* Dims everything but the card. */}
      <div ref={light} className="card-menu-light" style={{ top: card.top, left: card.left, width: card.width, height: card.height }} aria-hidden="true" />
      <div
        ref={ref}
        className={`splash-menu${end ? ' splash-menu--end' : ''}`}
        style={{ top: top ?? 0, bottom: 'auto', ...side, visibility: top == null ? 'hidden' : undefined, transformOrigin: `${end ? 'right' : 'left'} ${top > card.top ? 'top' : 'bottom'}` }}
        role="menu"
        tabIndex={-1}
        aria-label={`${label} options`}
      >
        {canStep(id, -1) && (
          <button className="splash-menu-item" role="menuitem" onClick={() => run(() => onStep(id, -1))}>
            <ArrowUp size={17} aria-hidden="true" /><span>Move up</span>
          </button>
        )}
        {canStep(id, 1) && (
          <button className="splash-menu-item" role="menuitem" onClick={() => run(() => onStep(id, 1))}>
            <ArrowDown size={17} aria-hidden="true" /><span>Move down</span>
          </button>
        )}
        {id === 'details' && (
          <button className="splash-menu-item" role="menuitem" onClick={() => run(onEditTiles)}>
            <LayoutGrid size={17} aria-hidden="true" /><span>Edit tiles</span>
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
