import { useEffect, useEffectEvent, useState } from 'react'
import { flushSync } from 'react-dom'
import { slotAt, stepAside } from '../utils/cardSlots'
import { haptic } from '../utils/haptics'
import { bounceFrom, endPress, sinkCard } from '../utils/tactilePress'

const HOLD_MS = 450
// Past a tap: from here the whole card sinks, until it springs up with its menu.
const SINK_MS = 180
// These fill their card and sink on their own (tactilePress.js).
const SINKS_ALONE = ':scope > :is(.rain-soon, .storm-card)'
const LANDING = { scale: '0.97' }
const HOLD_SLOP = 10
// This close to the top or bottom of the screen, the page scrolls along under the held card.
const EDGE = 120
const EDGE_SPEED = 0.7 // px a ms, at the very edge
const TOP_ROOM = 96    // the header
const SETTLE = { duration: 420, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
const ASIDE = 'translate 0.26s cubic-bezier(0.2, 0, 0, 1), opacity 0.2s ease'

// Things with a hold or a drag of their own.
const NOT_FROM = '[role="dialog"], [aria-modal="true"], .radar-expanded, input, select, textarea'

const clamp = (v, lo, hi) => Math.min(Math.max(lo, hi), Math.max(lo, v))
const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 }
// How far down the page the cards come up under the header. Between the top and there, the
// current weather is on its way into the header (useHeaderDock.js): no place to stop.
const dockedAt = (column) => column.getBoundingClientRect().top + window.scrollY - TOP_ROOM
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// The look of cards being moved (12-aqi-about.css), until settle() is done.
function lift(column, card) {
  column.dataset.arranging = ''
  card.dataset.held = ''
  document.documentElement.toggleAttribute('data-card-drag', true)
}

/**
 * Hold a card on the forecast for its menu; keep holding and move to drag it somewhere else.
 *   movable: ids of the cards that can move, in order. onMove(id, overId): put one in another's place.
 * Returns `menu` ({ id, x, y, card, held }, `held` until the finger is up), `closeMenu`,
 * `step(id, by)` to move a card one place, and `setColumn`, the ref of the element around the cards.
 */
export function useCardArrange({ on, movable, onMove }) {
  const [column, setColumn] = useState(null)
  const [menu, setMenu] = useState(null)

  const canMove = useEffectEvent((id) => movable.includes(id))
  const commit = useEffectEvent((id, overId) => flushSync(() => onMove(id, overId)))

  const cardsOf = (el, ok) => [...el.children].filter((c) => c.dataset.block && ok(c.dataset.block) && c.offsetHeight > 0)

  // Runs `change`, which may leave the cards in new places, and slides everything there from
  // wherever it was on screen. The page scrolls along so `card` stays in view.
  const settle = (el, card, change, moved) => {
    const all = [...el.children]
    const was = all.map(middle)
    for (const c of all) { c.style.transition = ''; c.style.translate = '' }
    change()
    if (moved) {
      const box = card.getBoundingClientRect()
      const at = was[all.indexOf(card)] - box.height / 2
      const lowest = window.innerHeight - 40 - box.height
      const to = window.scrollY + box.top - (lowest > TOP_ROOM ? clamp(at, TOP_ROOM, lowest) : TOP_ROOM)
      const docked = dockedAt(el)
      window.scrollTo({ top: to < docked ? (to < docked / 2 ? 0 : docked) : to, behavior: 'instant' })
    }
    const done = () => {
      delete el.dataset.arranging
      delete card.dataset.held
      document.documentElement.removeAttribute('data-card-drag')
    }
    if (reduced()) { done(); return }
    let back = null
    all.forEach((c) => {
      const by = was[all.indexOf(c)] - middle(c)
      if (c !== card && Math.abs(by) < 0.5) return
      const slide = c.animate({ translate: [`0 ${by}px`, '0 0'] }, SETTLE)
      if (c === card) back = slide
    })
    back.onfinish = () => { done(); if (moved) bounceFrom(card, LANDING) }
    back.oncancel = done
  }

  useEffect(() => {
    if (!on || !column) return
    let hold = null   // a finger down on a card, until it's long enough
    let picked = null // the card whose menu is up, with the finger still down
    let drag = null
    let swallow = false // the click that trails a hold isn't a tap on the card

    const cardAt = (target) => {
      if (!(target instanceof Element) || target.closest(NOT_FROM)) return null
      const card = target.closest('.sortable-block')
      return card?.parentElement === column && canMove(card.dataset.block) && !column.dataset.arranging ? card : null
    }
    const sink = () => {
      if (!hold || hold.card.querySelector(SINKS_ALONE)) return
      endPress() // the row or button under the finger
      hold.rise = sinkCard(hold.card, hold.x, hold.y)
    }
    const endHold = () => {
      clearTimeout(hold?.timer)
      clearTimeout(hold?.sinking)
      const from = hold?.rise?.()
      hold = null
      return from
    }

    // `from`: how far down the card was, for the light on it to spring up along with it.
    const open = (card, x, y, held, from = null) => {
      getSelection()?.removeAllRanges()
      // Its place at rest: the card itself is still springing, and tipped towards the finger.
      const r = column.getBoundingClientRect()
      const inside = card.offsetParent === column
      setMenu({
        id: card.dataset.block, x, y, held, from,
        card: {
          top: r.top + card.offsetTop - (inside ? 0 : column.offsetTop),
          left: r.left + card.offsetLeft - (inside ? 0 : column.offsetLeft),
          width: card.offsetWidth, height: card.offsetHeight,
        },
      })
    }

    const pick = () => {
      picked = hold
      const from = endHold()
      endPress()
      swallow = true
      haptic('heavy')
      open(picked.card, picked.x, picked.y, true, from)
    }

    // One loop draws the whole drag: the held card under the finger, and the scroll at the edges.
    const draw = (now) => {
      const d = drag
      if (!d) return
      const ms = Math.min(32, now - d.last)
      d.last = now
      const pull = d.y < TOP_ROOM + EDGE ? (TOP_ROOM + EDGE - d.y) / EDGE
        : d.y > window.innerHeight - EDGE ? -(d.y - window.innerHeight + EDGE) / EDGE : 0
      if (pull) d.way = -Math.sign(pull)
      // Away from the edge again: on past the header's part of the page, not to a stop in it.
      const between = d.way && window.scrollY > 0 && window.scrollY < d.docked
      if (pull || between) {
        const speed = pull ? clamp(Math.abs(pull), 0, 1) : 1
        const most = Math.max(d.scroll0, d.box.bottom + d.scroll0 - window.innerHeight + 60)
        d.scroll = clamp(d.scroll + d.way * speed * EDGE_SPEED * ms, 0, most)
        window.scrollTo({ top: d.scroll, behavior: 'instant' })
        d.scroll = clamp(d.scroll, window.scrollY - 1, window.scrollY + 1) // the end of the page
      }
      const held = d.spots[d.from]
      const last = d.spots.at(-1)
      const by = clamp(d.y - d.y0 + window.scrollY - d.scroll0, d.spots[0].top - held.top, last.top + last.height - held.top - held.height)
      d.cards[d.from].style.translate = `0 ${by}px`
      const to = slotAt(d.spots, d.from, by)
      if (to !== d.to) {
        d.to = to
        haptic('tap')
        d.cards.forEach((c, i) => { if (i !== d.from) c.style.translate = `0 ${stepAside(d.spots, d.from, to, i)}px` })
      }
      d.frame = requestAnimationFrame(draw)
    }

    const startDrag = (y) => {
      const { card, y: y0 } = picked
      picked = null
      setMenu(null)
      const cards = cardsOf(column, canMove)
      const from = cards.indexOf(card)
      if (from < 0) return
      const box = column.getBoundingClientRect()
      const now = performance.now()
      lift(column, card)
      drag = {
        cards, from, to: from, box, y, y0, way: 0, docked: dockedAt(column), scroll: window.scrollY, scroll0: window.scrollY, start: now, last: now,
        // Their places at rest, whatever is still springing. The column is positioned by lift().
        spots: cards.map((c) => ({ top: c.offsetTop, height: c.offsetHeight })),
      }
      cards.forEach((c) => { if (c !== card) c.style.transition = ASIDE })
      drag.frame = requestAnimationFrame(draw)
    }

    const drop = (keep) => {
      const d = drag
      if (!d) return
      drag = null
      cancelAnimationFrame(d.frame)
      const card = d.cards[d.from]
      const over = d.cards[d.to]
      const moved = keep && d.to !== d.from
      haptic('release')
      settle(column, card, () => { if (moved) commit(card.dataset.block, over.dataset.block) }, moved)
    }

    const down = (e) => {
      if (!e.isPrimary) { endHold(); return } // a second finger: a pinch
      swallow = false
      endHold()
      if (drag || picked || e.button !== 0) return
      const card = cardAt(e.target)
      if (card) hold = { card, x: e.clientX, y: e.clientY, timer: setTimeout(pick, HOLD_MS), sinking: setTimeout(sink, SINK_MS) }
    }
    const move = (e) => {
      if (!e.isPrimary) return
      if (drag) { drag.y = e.clientY; return }
      const from = hold ?? picked
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) <= HOLD_SLOP) return
      if (picked) startDrag(e.clientY)
      else endHold()
    }
    const up = (e) => {
      if (!e.isPrimary) return
      endHold()
      if (picked) { picked = null; setMenu((m) => m && { ...m, held: false }) }
      drop(true)
    }
    const cancel = () => {
      endHold()
      if (picked) { picked = null; setMenu(null) }
      drop(false)
    }
    const click = (e) => {
      if (!swallow) return
      swallow = false
      e.preventDefault()
      e.stopPropagation()
    }
    // The phone's own long press, which may beat the timer; or a right-click or the menu key.
    const context = (e) => {
      if (picked || drag) { e.preventDefault(); return }
      if (hold) { e.preventDefault(); pick(); return }
      const card = cardAt(e.target)
      if (!card) return
      e.preventDefault()
      const r = card.getBoundingClientRect()
      open(card, e.clientX || r.left + 40, e.clientY || Math.max(TOP_ROOM, r.top), false)
    }
    // Once a card is picked up, the finger moves it and not the page.
    const touch = (e) => { if ((picked || drag) && e.cancelable) e.preventDefault() }
    const noDrag = (e) => { if (hold || picked || drag) e.preventDefault() }

    column.addEventListener('pointerdown', down)
    column.addEventListener('contextmenu', context)
    column.addEventListener('dragstart', noDrag)
    column.addEventListener('touchmove', touch, { passive: false })
    window.addEventListener('click', click, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', cancel)
    return () => {
      cancel()
      setMenu(null)
      column.removeEventListener('pointerdown', down)
      column.removeEventListener('contextmenu', context)
      column.removeEventListener('dragstart', noDrag)
      column.removeEventListener('touchmove', touch)
      window.removeEventListener('click', click, true)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', cancel)
    }
  }, [on, column])

  const step = (id, by) => {
    if (!column) return
    const cards = cardsOf(column, (c) => movable.includes(c))
    const i = cards.findIndex((c) => c.dataset.block === id)
    const over = cards[i + by]
    if (i < 0 || !over) return
    lift(column, cards[i])
    settle(column, cards[i], () => flushSync(() => onMove(id, over.dataset.block)), true)
  }

  /** Whether a card has another above (-1) or below (1) it to trade places with. */
  const canStep = (id, by) => {
    if (!column) return false
    const cards = cardsOf(column, (c) => movable.includes(c))
    const i = cards.findIndex((c) => c.dataset.block === id)
    return i >= 0 && !!cards[i + by]
  }

  return { menu, closeMenu: () => setMenu(null), step, canStep, setColumn }
}
