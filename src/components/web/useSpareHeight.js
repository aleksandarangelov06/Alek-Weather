import { useLayoutEffect, useRef, useState } from 'react'

const MOST = 520

/**
 * For a page in a forecast overlay whose charts can stretch: how many more pixels they can take
 * before the page would scroll. Returns [ref for the page, spare]. The page has to grow with
 * `spare`, by all of it or by less.
 */
export function useSpareHeight() {
  const ref = useRef(null)
  const [spare, setSpare] = useState(0)
  useLayoutEffect(() => {
    const page = ref.current
    const body = page?.closest('.wm-overlay-body')
    if (!body) return
    const fit = () => {
      const { paddingTop, paddingBottom } = getComputedStyle(body)
      const left = Math.floor(body.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) - page.offsetHeight)
      // A pixel or two over is rounding; anything short is taken back at once.
      if (left < 0 || left > 2) setSpare((s) => Math.max(0, Math.min(MOST, s + left)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(body)
    ro.observe(page)
    return () => ro.disconnect()
  }, [])
  return [ref, spare]
}
