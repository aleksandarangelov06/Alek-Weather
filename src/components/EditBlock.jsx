import { ArrowDown, ArrowUp, GripVertical, Minus } from 'lucide-react'
import { blockMeta } from './blockMeta'

const SLIDE = { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' }

// Runs `move`, then slides every card it shifted from where it was to its new place. The page
// itself stays where it is. A tap in the middle of a slide carries on from there.
function slideCards(card, move) {
  const cards = [...card.parentElement.querySelectorAll('.edit-block')]
  const was = cards.map((el) => el.getBoundingClientRect().top)
  move()
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  requestAnimationFrame(() => {
    for (const el of cards) el.getAnimations().forEach((a) => { if (a.id === 'slide') a.cancel() })
    const by = cards.map((el, i) => was[i] - el.getBoundingClientRect().top)
    cards.forEach((el, i) => {
      if (Math.abs(by[i]) < 1) return
      const slide = el.animate({ translate: [`0 ${by[i]}px`, '0 0'] }, { ...SLIDE, id: 'slide' })
      if (el !== card) return
      // It passes over the one it trades places with.
      el.dataset.moving = ''
      slide.onfinish = () => { delete el.dataset.moving }
    })
  })
}

/**
 * A card of the forecast itself while its layout is edited: the real thing, held still, under
 * a bar that moves or removes it. A row for ReorderList, which gives it the drag's own props.
 *   content(id): the card. sample(id): a made-up one, shown only when the card is empty now.
 *   onStep(id, by): one place up (-1) or down (1), for a card too tall to drag comfortably.
 */
export function EditBlock({ id, onRemove, rowRef, handleRef, handleProps, style, dragging = false, content, sample, first, last, onStep }) {
  const { label } = blockMeta(id)
  const step = (e, by) => slideCards(e.currentTarget.closest('.edit-block'), () => onStep(id, by))
  return (
    <section ref={rowRef} className={`edit-block${dragging ? ' edit-block--dragging' : ''}`} style={style} aria-label={label}>
      <div className="edit-block-bar">
        {/* Outside the handle, so tapping a button can never start a drag. */}
        {onRemove && (
          <button
            type="button"
            className="reorder-row-action reorder-row-action--remove"
            onClick={() => onRemove(id)}
            aria-label={`Remove ${label}`}
          >
            <Minus size={16} strokeWidth={3} aria-hidden="true" />
          </button>
        )}
        <span className="edit-block-name">{label}<span className="edit-block-tag">Example</span></span>
        <button type="button" className="edit-block-btn" disabled={first} onClick={(e) => step(e, -1)} aria-label={`Move ${label} up`}>
          <ArrowUp size={18} aria-hidden="true" />
        </button>
        <button type="button" className="edit-block-btn" disabled={last} onClick={(e) => step(e, 1)} aria-label={`Move ${label} down`}>
          <ArrowDown size={18} aria-hidden="true" />
        </button>
        <span className="edit-block-btn edit-block-grip" ref={handleRef} {...handleProps} aria-label={`Drag ${label}`}>
          <GripVertical size={19} aria-hidden="true" />
        </span>
      </div>
      <div className="sortable-block edit-block-card edit-block-real" data-block={id} inert>{content(id)}</div>
      <div className="sortable-block edit-block-card edit-block-sample" inert>{sample(id)}</div>
    </section>
  )
}
