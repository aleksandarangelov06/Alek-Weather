import { useEffect, useState } from 'react'

export function smoothPath(pts) {
  if (pts.length < 2) return ''
  let d = `M ${pts[0][0]} ${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || p2
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2[0]} ${p2[1]}`
  }
  return d
}

// The element is state, not a ref object: a chart that first renders nothing is still
// measured once it shows.
export function useMeasure() {
  const [el, ref] = useState(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!el) return
    const read = (box) => setWidth(box.width)
    read(el.getBoundingClientRect())
    const ro = new ResizeObserver(([entry]) => read(entry.contentRect))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return [ref, width]
}

export function niceBounds(values, step = 5, pad = 1) {
  const clean = values.filter((v) => v != null && Number.isFinite(v))
  if (!clean.length) return { min: 0, max: 1 }
  const lo = Math.min(...clean)
  const hi = Math.max(...clean)
  const min = Math.floor((lo - pad) / step) * step
  const max = Math.ceil((hi + pad) / step) * step
  return { min, max: max === min ? min + step : max }
}

export function hashString(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return h
}
