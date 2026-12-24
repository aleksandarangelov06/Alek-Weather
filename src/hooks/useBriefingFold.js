import { useCallback } from 'react'

// The most space worth adding for it. Past this the page looks unevenly spaced from one place
// to the next, so the briefing stays where it is.
const MAX_PUSH_PX = 36
// Room under the chips for them to count as fully on screen.
const FOOT_PX = 16

/**
 * How far down to move a briefing that runs from `top` to `bottom` on a screen `screen` tall:
 * just past the bottom edge if the edge cuts through it, otherwise not at all.
 */
export function briefingPush(top, bottom, screen) {
  const push = Math.ceil(screen - top)
  const cut = push > 0 && bottom + FOOT_PX > screen
  return cut && push <= MAX_PUSH_PX ? push : 0
}

// From the top of the page, so neither the scroll nor a pull to refresh changes it.
function pageTop(el) {
  let y = 0
  for (let e = el; e; e = e.offsetParent) y += e.offsetTop
  return y
}

/**
 * The phone's one column: a briefing that the first screen would cut in half starts just below
 * it instead. Returns the ref for the element holding the blocks.
 */
export function useBriefingFold(on) {
  return useCallback((column) => {
    if (!on || !column) return
    let padded = []

    const clear = () => {
      for (const el of padded) el.style.paddingTop = ''
      padded = []
      column.style.removeProperty('--rain-bars-extra')
    }

    const fit = () => {
      // Never while it's being read further down: the page would jump.
      if (window.scrollY > 1) return
      const block = column.querySelector(':scope > [data-block="today"]')
      const text = block?.querySelector('.brief-stack')
      // Measured as it would be with nothing added, all before anything is painted.
      clear()
      if (!text?.offsetHeight) return
      const top = pageTop(text)
      const push = briefingPush(top, top + text.offsetHeight, window.innerHeight)
      if (!push) return
      // Shared out, so it doesn't show as one gap: some above each block, some in taller rain bars.
      const blocks = [...column.children]
      padded = blocks.slice(0, blocks.indexOf(block) + 1).filter((el) => el.offsetHeight)
      const bars = padded.some((el) => el !== block && el.querySelector('.rain-soon-bars'))
      const share = Math.ceil(push / (padded.length + (bars ? 1 : 0)))
      for (const el of padded) el.style.paddingTop = `${share}px`
      if (bars) column.style.setProperty('--rain-bars-extra', `${share}px`)
    }

    // Only what's above the briefing. Its own height changes when the day is switched, and it
    // shouldn't move away from the finger that did it.
    const sizes = new ResizeObserver(fit)
    const watch = () => {
      sizes.disconnect()
      if (column.previousElementSibling) sizes.observe(column.previousElementSibling)
      for (const el of column.children) {
        if (el.dataset.block === 'today') break
        sizes.observe(el)
      }
      fit()
    }
    const blocks = new MutationObserver(watch)
    watch()
    blocks.observe(column, { childList: true })
    window.addEventListener('resize', fit)
    return () => {
      sizes.disconnect()
      blocks.disconnect()
      window.removeEventListener('resize', fit)
      clear()
    }
  }, [on])
}
