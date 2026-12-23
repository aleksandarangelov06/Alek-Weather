import { useCallback, useRef, useState } from 'react'

const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])

/**
 * The phone styles on a screen wide enough for two columns: the left one (current weather,
 * storm, briefing) never moves while the forecast scrolls beside it.
 *
 * `blocks` are the ids of the cards that go there if there is room, the first to stay first;
 * in the column they are its last children, marked with data-block. Those that don't fit come
 * back in `spilled`, for the other column. If what always stays is itself too tall it is drawn
 * smaller (.weather-left--tight, 03-layout.css), and only if that isn't enough does the column
 * scroll (.weather-left--scrolls).
 * `contentRef` holds both columns. A new `contentKey` has every card tried on the left again.
 */
export function useSideColumn({ on, contentRef, blocks, contentKey }) {
  const [spilled, setSpilled] = useState([])
  const costs = useRef(new Map())  // the height each block took when last on the left
  const ids = blocks.join()

  const columnRef = useCallback((column) => {
    if (!on || !column) return
    const order = ids ? ids.split(',') : []
    let width = window.innerWidth
    costs.current = new Map()

    const fit = () => {
      if (column.hidden) return
      if (width !== window.innerWidth) {
        width = window.innerWidth
        costs.current = new Map()
      }
      // From the top of the page, so neither the scroll nor a pull to refresh changes it.
      const rest = contentRef.current?.offsetTop ?? 0
      const room = window.innerHeight - rest - parseFloat(getComputedStyle(column).paddingBottom)
      // By where the cards end, not scrollHeight, which counts shadows and glows as well.
      // Gives back the height of what always stays.
      const measure = () => {
        let fixed = 0
        let end = 0
        for (const el of column.children) {
          if (!el.offsetHeight) continue
          const bottom = el.offsetTop + el.offsetHeight
          if (order.includes(el.dataset.block)) costs.current.set(el.dataset.block, bottom - end)
          else fixed = bottom
          end = bottom
        }
        return fixed
      }
      // Full size first each time, all before anything is painted.
      column.classList.remove('weather-left--tight')
      let fixed = measure()
      if (fixed > room) {
        column.classList.add('weather-left--tight')
        fixed = measure()
      }
      let used = fixed
      const over = order.filter((id) => {
        const cost = costs.current.get(id) ?? 0
        if (used + cost > room) return true
        used += cost
        return false
      })
      setSpilled((was) => (same(was, over) ? was : over))
      const scrolls = fixed > room
      column.style.top = `${rest}px`
      column.style.maxHeight = scrolls ? `${window.innerHeight - rest}px` : ''
      column.classList.toggle('weather-left--scrolls', scrolls)
    }

    // The column's own size says nothing once it is held to the screen's: watch the cards.
    const sizes = new ResizeObserver(fit)
    const watch = () => {
      sizes.disconnect()
      sizes.observe(column)
      for (const el of column.children) sizes.observe(el)
    }
    const cards = new MutationObserver(watch)
    watch()
    cards.observe(column, { childList: true })
    window.addEventListener('resize', fit)
    return () => {
      sizes.disconnect()
      cards.disconnect()
      window.removeEventListener('resize', fit)
      column.style.top = ''
      column.style.maxHeight = ''
      column.classList.remove('weather-left--scrolls', 'weather-left--tight')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- contentKey: see above
  }, [on, contentRef, ids, contentKey])

  return { columnRef, spilled }
}
