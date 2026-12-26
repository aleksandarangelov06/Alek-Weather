// Downtown: stone towers that step back, concrete slabs, dark glass and brick, each with a face to
// the light and a side in shade, and the clutter roofs have.
import { clamp, lerp, seeded } from './shared'
const STONE = [[186, 172, 150], [170, 158, 142], [198, 186, 166]]
const BRICK = [[134, 86, 68], [118, 80, 68], [146, 104, 82]]
const SLAB = [[158, 158, 154], [142, 146, 146], [172, 168, 160]]
const GLASS = [[66, 78, 88], [56, 70, 78], [78, 88, 92]]
const COLORS = { stone: STONE, brick: BRICK, slab: SLAB, glass: GLASS }
// [across, width, height, kind], in widths and view heights, back to front.
const NEAR = {
  tall: [
    [0.690, 0.036, 0.128, 'glass'], [0.950, 0.034, 0.168, 'slab'], [0.735, 0.034, 0.156, 'slab'], [0.905, 0.036, 0.150, 'glass'], [0.655, 0.030, 0.074, 'stone'], [0.975, 0.040, 0.104, 'stone'],
    [0.790, 0.050, 0.232, 'stone'], [0.862, 0.036, 0.176, 'slab'],
    [0.700, 0.036, 0.092, 'glass'], [0.930, 0.038, 0.090, 'brick'], [0.610, 0.030, 0.046, 'brick'],
    [0.745, 0.034, 0.066, 'brick'], [0.838, 0.044, 0.112, 'stone'], [0.660, 0.036, 0.040, 'slab'], [0.990, 0.040, 0.062, 'slab'], [0.900, 0.034, 0.052, 'stone'],
  ],
  wide: [
    [0.448, 0.036, 0.098, 'glass'], [0.620, 0.036, 0.118, 'slab'], [0.516, 0.036, 0.150, 'slab'], [0.470, 0.036, 0.110, 'slab'], [0.590, 0.038, 0.142, 'glass'], [0.430, 0.032, 0.070, 'stone'], [0.640, 0.040, 0.092, 'stone'], [0.800, 0.036, 0.098, 'slab'],
    [0.532, 0.052, 0.232, 'stone'], [0.566, 0.036, 0.168, 'slab'], [0.502, 0.034, 0.128, 'glass'], [0.780, 0.034, 0.070, 'stone'],
    [0.485, 0.036, 0.062, 'brick'], [0.552, 0.046, 0.100, 'stone'], [0.612, 0.038, 0.074, 'brick'], [0.455, 0.036, 0.044, 'slab'], [0.822, 0.040, 0.054, 'brick'], [0.665, 0.036, 0.046, 'slab'],
  ],
}

/** Every building, back to front: { x, w, tall, far, kind, color, seed }, in view heights. */
export function downtown(wide, aspect) {
  const rand = seeded(wide ? 91 : 57)
  const out = []
  // The rest of the city, low and far off.
  for (const [far, base] of [[0.46, wide ? 0.058 : 0.078], [0.28, wide ? 0.044 : 0.060]]) {
    for (let x = -0.02 * aspect; x < 1.02 * aspect;) {
      const w = rand(0.018, 0.040)
      const near = Math.exp(-(((x / aspect - (wide ? 0.55 : 0.82)) / 0.22) ** 2))
      const kind = ['slab', 'stone', 'brick', 'slab', 'glass'][Math.floor(rand(0, 5))]
      out.push({ x, w, tall: base * rand(0.45, 1.1) * (1 + near * 1.6), far, kind, color: COLORS[kind][Math.floor(rand(0, 3))], seed: Math.floor(rand(1, 9999)) })
      x += w * rand(0.75, 1.25)
    }
  }
  NEAR[wide ? 'wide' : 'tall'].forEach(([across, w, tall, kind], k, all) => {
    out.push({ x: across * aspect - w / 2, w, tall, kind, far: lerp(0.20, 0.07, k / all.length), color: COLORS[kind][k % 3], seed: k * 131 + 17, near: true })
  })
  return out
}

// Its blocks from the ground up: [left, right, bottom, top] as shares. Old towers step back as they rise.
const blocksOf = (t) => (t.kind !== 'stone' || t.tall < 0.085 ? [[0, 1, 0, 1]]
  : t.tall > 0.2 ? [[0, 1, 0, 0.52], [0.10, 0.90, 0.52, 0.76], [0.22, 0.78, 0.76, 0.90], [0.34, 0.66, 0.90, 1]]
  : [[0, 1, 0, 0.74], [0.14, 0.86, 0.74, 1]])

const SIDE = 0.27 // how much of the width is the side in shade, on the right

/** One building, on the ground at `foot`: itself, or with `lights` only its lit windows. */
export function building(ctx, env, t, foot, lights) {
  const { h } = env
  const rand = seeded(t.seed)
  const px = h * 0.0056 // a floor
  // Its color, more or less lit; the shade is a little blue.
  const wall = (by, blue = 0) => env.tint(t.color.map((v, n) => v * by + [0, 3, 9][n] * blue), t.far)
  const faint = 1 - t.far * 1.2
// A few shades each, so whole runs of windows can be drawn in one color.
  const shade = (v, steps) => Math.round(v * steps) / steps
  const lit = (dim) => { const v = rand(); return v < 0.7 ? `rgba(255,212,146,${faint * dim * shade(rand(0.5, 1), 5)})` : `rgba(236,238,226,${faint * dim * shade(rand(0.4, 0.8), 5)})` }
  for (const [l, r, b, top] of blocksOf(t)) {
    const [x, w] = [(t.x + t.w * l) * h, t.w * (r - l) * h]
    const [y, y1] = [foot - t.tall * top * h, b ? foot - t.tall * b * h + 1 : foot + h * 0.05]
    const split = x + w * (1 - SIDE)
    if (lights) {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, y1 - y)
      ctx.globalCompositeOperation = 'source-over'
    } else {
      ctx.fillStyle = wall(1); ctx.fillRect(x, y, split - x + 0.5, y1 - y)
      ctx.fillStyle = wall(0.62, 1); ctx.fillRect(split, y, x + w - split, y1 - y)
    }
    const glass = t.kind === 'glass'
    const cols = Math.max(2, Math.round(w * (1 - SIDE) / (px * (glass ? 0.95 : t.kind === 'slab' ? 1.9 : 1.05))))
    const cell = (split - x) / cols
    const sideCols = Math.max(1, Math.round(cols * 0.42))
    const sideCell = (x + w - split) / sideCols
    const from = y + px * (glass ? 0.5 : 1)
    const panes = new Map() // the windows of each color
    const put = (color, ...rect) => { if (!panes.has(color)) panes.set(color, []); panes.get(color).push(rect) }
    const tints = new Map()
    for (let fy = from; fy < Math.min(y1, foot) - px * 0.5; fy += px) {
      const busy = rand() < 0.14 ? 0.85 : rand(0.15, 0.55)
      for (let k = 0; k < cols + sideCols; k++) {
        const side = k >= cols
        const cw = side ? sideCell : cell
        const cx = side ? split + (k - cols) * cw : x + k * cw
        const tone = rand()
        const [gx, gw, gh] = glass ? [0.06, 0.88, 0.86] : t.kind === 'slab' ? [0.05, 0.90, 0.50] : [0.27, 0.46, 0.62]
        const rect = [cx + cw * gx, fy, cw * gw, px * gh]
        if (lights) {
          if (tone < busy) put(lit(side ? 0.6 : 1), ...rect)
          continue
        }
        // Glass is dark, and each pane gives back a slightly different piece of sky.
        const sky = shade(glass ? clamp(0.10 + tone * 0.13 + 0.42 * (1 - (fy - y) / Math.max(1, foot - y))) * (side ? 0.45 : 1) : tone * 0.20 * (side ? 0.4 : 1), 25)
        const key = side ? -1 - sky : sky
        if (!tints.has(key)) tints.set(key, env.tint((glass ? t.color : [52, 60, 70]).map((v, n) => lerp(v * (side ? 0.72 : 1), env.air[n], sky)), t.far * 0.95))
        put(tints.get(key), ...rect)
      }
    }
    for (const [color, rects] of panes) {
      ctx.fillStyle = color
      for (const rect of rects) ctx.fillRect(...rect)
    }
    if (lights) continue
    // Piers and a cornice on stone and brick; a plain edge on the rest.
    if (t.kind === 'stone' && t.near) {
      ctx.fillStyle = wall(1.10)
      for (let k = 0; k <= cols; k += 2) ctx.fillRect(x + k * cell - cell * 0.12, y, cell * 0.24, Math.min(y1, foot) - y)
    }
    const lip = glass ? px * 0.35 : px * 0.7
    ctx.fillStyle = wall(glass ? 1.25 : 1.12); ctx.fillRect(x - (glass ? 0 : px * 0.15), y - lip * 0.4, split - x + px * 0.15, lip)
    ctx.fillStyle = wall(0.70, 1); ctx.fillRect(split, y - lip * 0.4, x + w - split + (glass ? 0 : px * 0.15), lip)
    if (env.roof > 0.15) {
      ctx.fillStyle = env.tint([236, 242, 250], t.far, clamp(env.roof))
      ctx.fillRect(x - px * 0.1, y - lip * 0.4 - px * 0.35, w + px * 0.2, px * 0.5)
    }
  }
  if (lights) return
  // Roofs: plant rooms, water tanks, a mast.
  const y = foot - t.tall * h
  const box = (l, w, tall, by = 0.86) => {
    const [bx, bw] = [(t.x + t.w * l) * h, t.w * w * h]
    ctx.fillStyle = wall(by); ctx.fillRect(bx, y - tall * px, bw * 0.7, tall * px)
    ctx.fillStyle = wall(by * 0.65, 1); ctx.fillRect(bx + bw * 0.7, y - tall * px, bw * 0.3, tall * px)
  }
  if (t.kind === 'slab') { box(0.18, 0.40, 1.5); box(0.64, 0.16, 0.8) }
  if (t.kind === 'glass') box(0.14, 0.62, 1.2, 1.15)
  if (t.kind === 'brick' && t.near) {
    const [cx, r] = [(t.x + t.w * 0.32) * h, px * 0.85]
    ctx.strokeStyle = env.tint([60, 52, 46], t.far); ctx.lineWidth = px * 0.14
    ctx.beginPath(); for (const d of [-0.7, 0, 0.7]) { ctx.moveTo(cx + d * r, y); ctx.lineTo(cx + d * r, y - px) } ctx.stroke()
    ctx.fillStyle = env.tint([112, 86, 66], t.far); ctx.fillRect(cx - r, y - px * 2.3, r * 2, px * 1.4)
    ctx.fillStyle = env.tint([78, 62, 52], t.far); ctx.beginPath(); ctx.moveTo(cx - r * 1.1, y - px * 2.3); ctx.lineTo(cx, y - px * 3); ctx.lineTo(cx + r * 1.1, y - px * 2.3); ctx.fill()
    box(0.62, 0.22, 1)
  }
  if (t.kind === 'stone' && t.tall > 0.2) {
    const cx = (t.x + t.w * 0.5) * h
    ctx.fillStyle = env.tint([112, 132, 122], t.far)
    ctx.beginPath(); ctx.moveTo(cx - t.w * 0.16 * h, y); ctx.lineTo(cx, y - px * 4.5); ctx.lineTo(cx + t.w * 0.16 * h, y); ctx.fill()
    ctx.strokeStyle = env.tint([96, 104, 108], t.far); ctx.lineWidth = Math.max(1, px * 0.16)
    ctx.beginPath(); ctx.moveTo(cx, y - px * 4); ctx.lineTo(cx, y - px * 9); ctx.stroke()
  }
}
