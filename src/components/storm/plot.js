// What the Storm Center's charts share: their curve, and labels that keep out of each other's way.

const GAP = 10 // px between two labels

/** A smooth line through [x, y] points that never dips below zero or bulges past a peak. */
export function curve(points) {
  const n = points.length
  // How steep each piece is, and at each point a slope no steeper than the pieces it joins.
  const steep = points.slice(1).map(([x, y], k) => (y - points[k][1]) / (x - points[k][0] || 1))
  const slope = points.map((_, k) => {
    if (k === 0 || k === n - 1) return 0
    const [a, b] = [steep[k - 1], steep[k]]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  let d = `M${points[0][0]},${points[0][1]}`
  for (let k = 1; k < n; k++) {
    const [x0, y0] = points[k - 1]
    const [x1, y1] = points[k]
    const third = (x1 - x0) / 3
    d += `C${x0 + third},${y0 + slope[k - 1] * third} ${x1 - third},${y1 - slope[k] * third} ${x1},${y1}`
  }
  return d
}

/**
 * Labels { key, text, x: 0 to 1 } along a chart `width` px wide, each centered on its place
 * and `letter` px a letter. The first ones given win the room.
 */
export function placed(labels, width, letter) {
  const taken = []
  for (const { key, text, x } of labels) {
    const w = text.length * letter
    const left = Math.max(0, Math.min(x * width - w / 2, width - w))
    if (taken.every((t) => left + w + GAP <= t.left || left >= t.left + t.w + GAP)) {
      taken.push({ key, text, left, w, side: left === 0 ? 'start' : left === width - w ? 'end' : 'center' })
    }
  }
  return taken
}
