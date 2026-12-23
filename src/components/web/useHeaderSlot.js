import { useLayoutEffect, useState } from 'react'

// For a pill at the left or right end of the header: sets --wp-top and --wp-h
// on it so it sits level with the tab bar at the same height, and returns how
// much room it has before it would reach the bar.
export function useHeaderSlot(ref, side, initial) {
  const [room, setRoom] = useState(initial)

  useLayoutEffect(() => {
    const el = ref.current
    const header = el?.closest('.app-header')
    const tabs = header?.querySelector('.web-tabs')
    const row = header?.querySelector('.web-tabs-row')
    if (!tabs || !row) return
    const fit = () => {
      el.style.setProperty('--wp-top', `${row.offsetTop + tabs.offsetTop}px`)
      el.style.setProperty('--wp-h', `${tabs.offsetHeight}px`)
      // Where the layout puts the pill, not where it is drawn: it may be bouncing in.
      const left = header.getBoundingClientRect().left + el.offsetLeft
      let space
      if (side === 'left') {
        space = tabs.getBoundingClientRect().left - left - 14
      } else {
        let end = tabs.getBoundingClientRect().right
        for (const c of row.children) end = Math.max(end, c.getBoundingClientRect().right)
        space = left + el.offsetWidth - end - 14
      }
      space = Math.max(0, Math.floor(space))
      el.style.setProperty('--wp-room', `${space}px`)
      setRoom(space)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(header)
    ro.observe(tabs)
    const mo = new MutationObserver(fit)
    mo.observe(row, { childList: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [ref, side])

  return room
}
