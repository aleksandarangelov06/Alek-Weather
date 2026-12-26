// The shore: a pier running out to sea, and palms that bend with the gusts, or on a cold
// coast a lighthouse. The sea and its waves are the shader's.
import { clamp, glowAt, keptLayer, lerp, seeded, shoreAt, washedAt } from './shared'
import { house, placer } from './house'

const SPOT = { tall: 0.81, wide: 0.545 }
// [across, height, lean], in widths and view heights, back to front.
const PALMS = {
  tall: [[0.97, 0.200, 0.10], [0.70, 0.165, -0.16], [0.83, 0.290, -0.13]],
  wide: [[0.625, 0.200, 0.08], [0.93, 0.260, -0.10], [0.985, 0.200, 0.08], [0.505, 0.190, -0.18], [0.555, 0.320, -0.12]],
}

// ── The pier ──
// Worked out in space and seen from the beach: the eye is EYE above the water, the deck
// higher still, so it runs down to the horizon as it goes.
const EYE = 0.5
const DECK = 0.80
const PIER = {
  tall: { from: [-0.31, 3.2], to: [0.035, 17] },
  wide: { from: [-0.92, 3.2], to: [-0.085, 17] },
}
const BAYS = 15
const FIRST = -2 // It starts behind the viewer's shoulder, out of view, not in the middle of it.
const lit = (k) => k > 0 && k % 3 === 1 // the bays with a lamp
const WOOD = [134, 104, 78]
// A lamp's post: where across the pier its middle is, how wide, and how deep along the pier.
const POST = { edge: 1.24, wide: 0.27, deep: 0.0072 }
const LANTERN = 0.62 // how far over the deck a lamp's light is
const ROWS = BAYS - FIRST + 1
const CLEAR = 0.017 // how far from the waterline a leg stands where the waves run up: further than a gale's do
const LEG = 0.036 // how thick a leg is
const FLAT = 0.34 // how round its foot looks from here, as in the shader

function pierShape(layout) {
  const { from: [s0, z0], to: [s1, z1] } = PIER[layout]
  const [x0, x1] = [s0 * z0, s1 * z1]
  const long = Math.hypot(x1 - x0, z1 - z0)
  // Across the deck, from the far edge to the near one.
  const side = [(z1 - z0) / long * 0.34, -(x1 - x0) / long * 0.34]
  return (u, edge, y) => {
    const x = lerp(x0, x1, u) + side[0] * edge
    const z = lerp(z0, z1, u) + side[1] * edge
    return [x / z, (y - EYE) / z, 1 / z]
  }
}

// The house at the end: where it stands, and the legs under it, along its two sides (0 to 1).
const hutAt = (x, y, s) => ({ x: x + s * 0.10, y, yaw: 0.80, long: s * 1.15, wide: s * 0.86, dist: s * 6 })
const HUT = 1.25
const HUT_LEG = 0.030
const HUT_LEGS = [[1.1, 1.1], [0.5, 1.1], [1.1, 0.5], [-0.1, 1.1], [0.5, 0.5], [1.1, -0.1], [-0.1, 0.5], [0.5, -0.1], [-0.1, -0.1]]

const feet = (at, u, horizon) => [-1, 1].map((edge) => { const [x, y, near] = at(u, edge, 0); return [x, horizon + y, near * LEG] })

/**
 * The rows of legs, far to near, as how far along the pier each is. They're a bay apart, but none
 * stands where the waves come and go: there the foam would pass in front of its feet, not round
 * them. The pier takes a longer step over that, as short as it can be.
 */
function rowsOf(at, { aspect, horizon, spot, warm }) {
  const clear = (u) => feet(at, u, horizon).every(([x, y, r]) => (
    // The far ones are too small to tell.
    r < 0.0035 || y < -r || Math.abs(x) > aspect / 2 + r || Math.abs(y - shoreAt(x, horizon, spot, warm)) >= lerp(0.005, CLEAR, washedAt(x, spot, warm))))
  let best = null
  for (let start = 0; start < 1; start += 0.04) {
    const rows = [1 - start / BAYS]
    let longest = 0
    while (rows.length < ROWS) {
      let step = 1
      while (step < 5 && !clear(rows.at(-1) - step / BAYS)) step += 0.02
      longest = Math.max(longest, step)
      rows.push(rows.at(-1) - step / BAYS)
      if (rows.at(-1) < FIRST / BAYS) break
    }
    if (!best || longest < best.longest - 0.01) best = { rows, longest }
  }
  return best.rows
}

/** Where each leg meets the ground: [across from the middle, up, half its width], in view heights.
    A width below zero: it stands in water only, whatever land is in front of it. */
function legsOf(at, horizon, rows) {
  const legs = rows.flatMap((u) => feet(at, u, horizon))
  const [x, y, near] = at(1, 0, DECK)
  const s = near * HUT
  const spot = placer(hutAt(x, 1 - horizon - y, s), 1 - horizon)
  // The shader takes a set number: the last ones again, for any there aren't.
  while (legs.length < ROWS * 2) legs.push(legs.at(-1))
  return [...legs, ...HUT_LEGS.map(([a, b]) => { const [px, py] = spot(a, b, -DECK * near); return [px, 1 - py, -s * HUT_LEG] })]
}

function* drawPier(ctx, env, at, spot, warm, rows) {
  const { w, h, horizon } = env
  const px = (u, edge, y) => { const [a, b] = at(u, edge, y); return [w / 2 + a * h, h * (1 - horizon) - b * h] }
  const size = (u) => at(u, 0, 0)[2] * h
  const far = (u) => Math.max(0.02, 0.05 + 0.34 * u)
  const quad = (points, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    points.forEach((p, k) => (k ? ctx.lineTo(...p) : ctx.moveTo(...p)))
    ctx.fill()
  }
  const line = (a, b, width, color) => {
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(0.6, width)
    ctx.beginPath()
    ctx.moveTo(...a)
    ctx.lineTo(...b)
    ctx.stroke()
  }

  // The house at the end, on a platform and legs of its own.
  const [hx, hy] = px(1, 0, DECK)
  const s = size(1) * HUT
  const water = px(1, 0, 0)[1] - hy
  house(ctx, env, {
    ...hutAt(hx, hy, s), tall: s * 0.46, rise: s * 0.34, far: far(1) * 0.7,
    wall: [232, 226, 212], roof: [176, 84, 62], front: 0.98, end: 0.72,
    windows: [[0.2, 0.15, 0.3, 0.68], [0.5, 0.15, 0.3, 0.68], [0.8, 0.15, 0.3, 0.68]],
    gable: [[0.25, 0.18, 0.3, 0.68], [0.68, 0.22, 0.05, 0.68, true]],
    under(at, fill, tone) {
      const deep = s * 0.09
      const [n, m] = [-0.16, 1.16]
      for (const [a, b] of HUT_LEGS) {
        const [x, top] = at(a, b, -deep)
        // The headland stands in front of some of them.
        const foot = Math.min(at(a, b, -water)[1], h * (1 - shoreAt((x - w / 2) / h, horizon, spot, warm)))
        if (foot <= top) continue
        const r = s * HUT_LEG
        fill([[x - r, top], [x + r, top], [x + r, foot], [x - r, foot]], tone(WOOD, 0.42))
        fill([[x, top], [x + r, top], [x + r, foot], [x, foot]], tone(WOOD, 0.62))
      }
      fill([at(n, n, -deep), at(m, n, -deep), at(m, m, -deep), at(n, m, -deep)], tone(WOOD, 0.34))
      fill([at(n, n, -deep), at(m, n, -deep), at(m, n, 0), at(n, n, 0)], tone(WOOD, 1))
      fill([at(n, n, -deep), at(n, m, -deep), at(n, m, 0), at(n, n, 0)], tone(WOOD, 0.66))
    },
  })
  yield

  const wood = (shade, u) => env.tint(WOOD.map((v) => v * shade), far(u))
  // A side of something running along the pier, between two heights.
  const along = (u, v, edge, low, high, color) => quad([px(u, edge, low), px(v, edge, low), px(v, edge, high), px(u, edge, high)], color)
  const bays = Array.from({ length: BAYS - FIRST }, (_, k) => BAYS - 1 - k)
  const ends = (k) => [k / BAYS, (k + 1) / BAYS]

  const rail = (k, edge, shade) => {
    const [u, v] = ends(k)
    const t = size(u)
    along(u, v, edge, DECK + 0.115, DECK + 0.13, wood(shade * 0.86, u))
    line(px(u, edge, DECK), px(u, edge, DECK + 0.21), t * 0.026, wood(shade * 0.70, u))
    along(u, v, edge, DECK + 0.20, DECK + 0.228, wood(shade, u))
  }
  // The far rail stands behind the deck, which hides most of it from down here.
  for (const k of bays) rail(k, -1, 0.72)
  yield

  // A lamp: a stout post bolted to the side of the deck, an iron pole up from it, and a lantern.
  const lamp = (u) => {
    const [x, y] = px(u + POST.deep / 2, POST.edge, DECK)
    const t = size(u)
    const up = (v) => y - v * t
    // Straight-sided, `a` half wide at the foot and `b` at the top.
    const part = (low, high, a, b, color, from = -1, to = 1) => quad([[x + from * a * t, up(low)], [x + to * a * t, up(low)], [x + to * b * t, up(high)], [x + from * b * t, up(high)]], color)
    const iron = (shade) => env.tint([58, 64, 72].map((v) => v * shade), far(u))
    const round = (low, high, a, b) => {
      part(low, high, a, b, iron(0.85))
      part(low, high, a, b, iron(1.45), 0.05, 0.65)
    }
    round(0.29, 0.315, 0.026, 0.018)
    round(0.315, 0.55, 0.0125, 0.010)
    // The lantern: a cup, four panes that widen upward, and a roof with a knob.
    round(0.55, 0.572, 0.014, 0.036)
    part(0.572, 0.665, 0.032, 0.046, env.tint([176, 190, 194], far(u)))
    part(0.572, 0.665, 0.032, 0.046, env.tint([212, 222, 222], far(u)), 0.05, 0.8)
    part(0.572, 0.665, 0.032, 0.046, `rgba(255,222,150,${env.lamps})`)
    part(0.590, 0.632, 0.010, 0.006, env.lamps > 0.3 ? 'rgb(255,248,224)' : env.tint([240, 236, 220], far(u)))
    for (const side of [-1, 1]) part(0.572, 0.665, 0.032, 0.046, iron(1), side, side * 0.80)
    part(0.572, 0.665, 0.032, 0.046, iron(1), -0.07, 0.07)
    part(0.665, 0.677, 0.060, 0.060, iron(0.8))
    part(0.677, 0.715, 0.056, 0.014, iron(1.05))
    part(0.677, 0.715, 0.056, 0.014, iron(1.5), 0.05, 0.7)
    part(0.715, 0.737, 0.008, 0.005, iron(1))
    if (env.roof > 0.25) part(0.685, 0.722, 0.054, 0.014, env.tint([240, 245, 252], far(u)))
    // The post, square and seen from below like the beams: its underside, the end toward us in
    // shade, and its outer side in the light.
    const box = (grow, low, high, shade, open = true, paint = wood) => {
      const [u0, u1] = [u - grow * POST.deep, u + (1 + grow) * POST.deep]
      const [e0, e1] = [-1, 1].map((k) => POST.edge + k * POST.wide * (0.5 + grow))
      const [a, b] = [DECK + low, DECK + high]
      if (open) quad([px(u0, e0, a), px(u1, e0, a), px(u1, e1, a), px(u0, e1, a)], paint(0.30 * shade, u))
      along(u0, u1, e1, a, b, paint(1.16 * shade, u))
      quad([px(u0, e0, a), px(u0, e1, a), px(u0, e1, b), px(u0, e0, b)], paint(0.66 * shade, u))
    }
    box(0, -0.12, 0.27, 1)
    // The cap's shadow on it, and the bolts through its side.
    box(0, 0.245, 0.27, 0.72, false)
    for (const v of [-0.075, -0.005]) along(u + POST.deep * 0.35, u + POST.deep * 0.65, POST.edge + POST.wide / 2, DECK + v - 0.008, DECK + v + 0.008, iron(0.6))
    box(0.18, 0.27, 0.30, 1.08)
    if (env.roof > 0.25) box(0.16, 0.30, 0.318, 1, false, (v) => env.tint([240, 245, 252].map((c) => c * Math.min(1, 0.55 + v * 0.45)), far(u)))
  }

  // The deck from below: planks across, on beams running out to sea.
  for (const k of bays) {
    const [u, v] = ends(k)
    quad([px(u, -1.06, DECK - 0.03), px(v, -1.06, DECK - 0.03), px(v, 1.06, DECK - 0.03), px(u, 1.06, DECK - 0.03)], wood(0.36, u))
    if (size(u) > 60) {
      for (let j = 0; j < 7; j++) line(px(lerp(u, v, j / 7), -1.06, DECK - 0.03), px(lerp(u, v, j / 7), 1.06, DECK - 0.03), size(u) * 0.007, wood(0.22, u))
    }
    for (const edge of [-0.62, -0.2, 0.22, 0.64]) along(u, v, edge, DECK - 0.10, DECK - 0.03, wood(0.50, u))
    if (k % 3 === 0) yield
  }

  // Round legs, darker on the side away from the light and where the tide reaches.
  const leg = (u, edge) => {
    const [x, top] = px(u, edge, DECK - 0.10)
    const bottom = px(u, edge, 0)[1]
    const r = Math.max(0.5, at(u, edge, 0)[2] * h * LEG)
    // The sand and the water at its foot are the shader's (PILES), which knows where the waves
    // are. A soft edge lets them show round it.
    const seat = () => {
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0,0,0,0.42)'
      for (const up of [0.22, 0.14, 0.06]) {
        ctx.beginPath()
        for (let j = 0; j <= 12; j++) { const k = lerp(-1, 1, j / 12); ctx.lineTo(x + k * r * 1.1, bottom + r * (FLAT * Math.sqrt(1 - k * k) - up)) }
        ctx.lineTo(x + r * 1.1, bottom + r)
        ctx.lineTo(x - r * 1.1, bottom + r)
        ctx.fill()
      }
      ctx.restore()
    }
    const strip = (from, to, high, color) => {
      const foot = (k) => bottom + r * FLAT * Math.sqrt(1 - k * k)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(x + from * r, high)
      ctx.lineTo(x + to * r, high)
      for (let j = 0; j <= 4; j++) { const k = lerp(to, from, j / 4); ctx.lineTo(x + k * r, foot(k)) }
      ctx.fill()
    }
    strip(-1, 1, top, wood(0.50, u))
    if (r < 1.4) { seat(); return }
    strip(-1, -0.45, top, wood(0.38, u))
    strip(0.10, 0.72, top, wood(0.66, u))
    strip(0.72, 1, top, wood(0.55, u))
    strip(-1, 1, px(u, edge, 0.15)[1], env.tint([34, 32, 26], far(u), 0.5))
    seat()
  }
  for (const [k, u] of rows.entries()) {
    const back = u + 0.010
    const t = size(u)
    leg(u, -1)
    line(px(u, 1, DECK - 0.18), px(u, -1, 0.24), t * 0.026, wood(0.40, u))
    line(px(u, -1, DECK - 0.18), px(u, 1, 0.24), t * 0.026, wood(0.52, u))
    leg(u, 1)
    // The beam across their tops: its underside, its near end and its face.
    const [low, high] = [DECK - 0.19, DECK - 0.09]
    quad([px(u, -1.2, low), px(back, -1.2, low), px(back, 1.2, low), px(u, 1.2, low)], wood(0.26, u))
    along(u, back, 1.2, low, high, wood(0.84, u))
    quad([px(u, -1.2, low), px(u, 1.2, low), px(u, 1.2, high), px(u, -1.2, high)], wood(0.56, u))
    if (k % 2) yield
  }

  // The near side of the deck, the ends of its planks standing out over it.
  for (const k of bays) {
    const [u, v] = ends(k)
    along(u, v, 1.06, DECK - 0.09, DECK + 0.01, wood(0.78, u))
    along(u, v, 1.10, DECK - 0.012, DECK + 0.03, wood(1.06, u))
    along(u, v, 1.10, DECK - 0.022, DECK - 0.012, wood(0.42, u))
    if (env.roof > 0.25) along(u, v, 1.10, DECK + 0.025, DECK + 0.05, env.tint([240, 245, 252], far(u)))
  }
  yield
  for (const k of bays) {
    const u = k / BAYS
    rail(k, 1, 1.10)
    if (env.roof > 0.25) along(u, (k + 1) / BAYS, 1, DECK + 0.225, DECK + 0.243, env.tint([240, 245, 252], far(u)))
  }
  yield
  for (const k of bays) if (lit(k)) lamp(k / BAYS)
}

// ── Palms ──

function palm(ctx, env, x, y, tall, lean, seed) {
  const push = clamp(env.gust / 65)
  const time = env.time
  const sway = Math.sin(time * 1.1 + seed) * lerp(0.008, 0.030, push) + Math.sin(time * 2.9 + seed * 3) * 0.010 * push
  const cx = x + tall * (lean + push * 0.24 + sway)
  const cy = y - tall * (1 - push * 0.07)
  const kx = x + tall * lean * 0.10
  const ky = y - tall * 0.55
  const spine = (t) => [(1 - t) ** 2 * x + 2 * t * (1 - t) * kx + t * t * cx, (1 - t) ** 2 * y + 2 * t * (1 - t) * ky + t * t * cy]
  const wide = (t) => tall * lerp(0.026, 0.013, t) * (1 + 0.5 * Math.exp(-t * 14))

  const g = ctx.createLinearGradient(cx - tall * 0.03, 0, cx + tall * 0.03, 0)
  g.addColorStop(0, env.tint([92, 74, 58]))
  g.addColorStop(1, env.tint([172, 146, 112]))
  ctx.fillStyle = g
  ctx.beginPath()
  for (let k = 0; k <= 12; k++) { const [a, b] = spine(k / 12); ctx.lineTo(a - wide(k / 12), b) }
  for (let k = 12; k >= 0; k--) { const [a, b] = spine(k / 12); ctx.lineTo(a + wide(k / 12), b) }
  ctx.fill()
  ctx.strokeStyle = env.tint([74, 58, 46], 0, 0.55)
  ctx.lineWidth = Math.max(0.5, tall * 0.004)
  ctx.beginPath()
  for (let k = 1; k < 22; k++) {
    const [a, b] = spine(k / 22)
    ctx.moveTo(a - wide(k / 22), b)
    ctx.quadraticCurveTo(a, b + tall * 0.006, a + wide(k / 22), b)
  }
  ctx.stroke()

  const FRONDS = 13
  ctx.lineCap = 'round'
  for (let k = 0; k < FRONDS; k++) {
    // Back ones first, dark; the front ones catch the light.
    const order = (k * 7) % FRONDS
    const front = k / FRONDS
    let a = lerp(-3.50, 0.36, order / (FRONDS - 1)) + Math.sin(seed * 5 + order * 2.3) * 0.16
    // The gust folds them all over to leeward.
    a = lerp(a, 0.12 + Math.sin(order * 1.9) * 0.30, push * 0.72)
    a += Math.sin(time * lerp(1.6, 9, push) + order * 1.7) * lerp(0.020, 0.055, push)
    const L = tall * 0.47 * (0.80 + 0.20 * Math.sin(order * 2.7 + seed))
    // The upright ones arch over; the low ones only hang.
    const droop = L * lerp(0.34 + 0.42 * Math.max(0, -Math.sin(a)), 0.20, push)
    const [ux, uy] = [Math.cos(a), Math.sin(a)]
    const leaf = [30, 82, 46].map((v, n) => lerp(v, [112, 166, 62][n], front * (0.45 + 0.55 * (uy < 0.1 ? 1 : 0.4))))
    ctx.strokeStyle = env.tint(leaf)
    ctx.lineWidth = Math.max(0.7, L * 0.020)
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    const N = 20
    for (let j = 1; j <= N; j++) {
      const t = j / N
      const px = cx + ux * L * t
      const py = cy + uy * L * t + droop * t ** 2.4
      ctx.lineTo(px, py)
    }
    for (let j = 1; j < N; j++) {
      const t = j / N
      const px = cx + ux * L * t
      const py = cy + uy * L * t + droop * t ** 2.4
      let [tx, ty] = [ux * L, uy * L + 2.4 * droop * t ** 1.4]
      const n = Math.hypot(tx, ty)
      tx /= n
      ty /= n
      const len = L * 0.205 * Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.15)) ** 0.7
      for (const dir of [-1, 1]) {
        const lx = tx * 0.62 - ty * dir * 0.66 + push * 0.35
        const ly = ty * 0.62 + tx * dir * 0.66 + 0.42 * (1 - push * 0.6)
        ctx.moveTo(px, py)
        ctx.lineTo(px + lx * len, py + ly * len)
      }
    }
    ctx.stroke()
  }
  ctx.fillStyle = env.tint([96, 70, 46])
  for (const [dx, dy] of [[-0.022, 0.018], [0.016, 0.026], [0.002, 0.012]]) {
    ctx.beginPath()
    ctx.arc(cx + dx * tall, cy + dy * tall, tall * 0.017, 0, 6.29)
    ctx.fill()
  }
}

// ── The lighthouse ──

// How much light falls on something round, `k` across it from -1 to 1. The light's to the right.
const roundLight = (k) => 0.42 + 0.60 * Math.max(0, k * 0.58 + Math.sqrt(1 - k * k) * 0.80) + 0.10 * Math.max(0, -k) ** 3

const lampAt = (y, tall) => y - tall * 0.885

// `land(px)` is the top of the ground there, in px from the top of the view.
function* drawLighthouse(ctx, env, land, x, y, tall) {
  // The headland falls away to the left, so what touches the ground follows it down.
  const lie = (px) => land(px) + y - land(x)
  const top = y - tall
  const [foot, neck] = [tall * 0.092, tall * 0.056]
  const body = y - tall * 0.80
  // It flares a little at the foot.
  const half = (py) => { const t = clamp((py - body) / (y - body)); return lerp(neck, foot, t * 0.82 + 0.18 * t ** 4) }
  // Seen from the ground, anything level going round it bows upward, more the higher it is.
  const bow = (py, r) => r * 0.42 * clamp((y - py) / tall)
  const arc = (py, r, back = false) => ctx.ellipse(x, py, r, bow(py, r), 0, back ? 2 * Math.PI : Math.PI, back ? Math.PI : 2 * Math.PI, back)
  const disc = (py, r, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, py, r, bow(py, r), 0, 0, 6.29)
    ctx.fill()
  }
  // Something round, from `high` down to `low`, shaded a sliver at a time.
  const turned = (high, low, radius, rgb, alpha = 1) => {
    ctx.save()
    ctx.beginPath()
    arc(high, radius(high))
    for (let j = 1; j <= 8; j++) { const py = lerp(high, low, j / 8); ctx.lineTo(x + radius(py), py) }
    arc(low, radius(low), true)
    for (let j = 7; j >= 0; j--) { const py = lerp(high, low, j / 8); ctx.lineTo(x - radius(py), py) }
    ctx.clip()
    const [r0, r1] = [radius(high), radius(low)]
    const lift = bow(high, r0) + 2
    for (let j = 0; j < 26; j++) {
      const [k, end] = [j / 13 - 1, alpha === 1 ? 1.02 : (j + 1) / 13 - 1]
      ctx.fillStyle = env.tint(rgb.map((v) => v * roundLight(k + 1 / 26)), 0, alpha)
      ctx.beginPath()
      ctx.moveTo(x + r0 * k, high - lift)
      ctx.lineTo(x + r0 * end, high - lift)
      ctx.lineTo(x + r1 * end, low + 1)
      ctx.lineTo(x + r1 * k, low + 1)
      ctx.fill()
    }
    ctx.restore()
  }
  const iron = [58, 64, 72]

  // The keeper's house, behind it.
  const s = tall * 0.27
  const ground = clamp(env.ground)
  house(ctx, env, {
    x: x + foot + s * 0.36, y: y + tall * 0.012, yaw: 0.42, long: s * 1.35, wide: s * 0.95, tall: s * 0.46, rise: s * 0.36, dist: s * 5,
    wall: [240, 238, 230], roof: [158, 64, 54], front: 0.97, end: 0.68,
    windows: [[0.17, 0.13, 0.32, 0.70], [0.46, 0.15, 0.05, 0.70, true], [0.76, 0.13, 0.32, 0.70]],
    gable: [[0.42, 0.18, 0.32, 0.70]],
  })
  yield

  // Its shadow, lying away from the light.
  ctx.fillStyle = 'rgba(14,22,18,0.24)'
  ctx.beginPath()
  for (let k = 0; k <= 40; k++) {
    const a = k / 40 * 2 * Math.PI
    const px = x - foot * 0.7 + Math.cos(a) * foot * 1.9
    ctx.lineTo(px, lie(px) + tall * (0.010 + 0.016 * Math.sin(a)))
  }
  ctx.fill()

  const deck = body - tall * 0.024
  const wide = neck * 1.55
  const post = (angle, front) => {
    const [px, py] = [x + Math.cos(angle) * wide * 0.96, deck + (front ? -1 : 1) * Math.sin(angle) * bow(deck, wide)]
    ctx.moveTo(px, py)
    ctx.lineTo(px, py - tall * 0.046)
  }
  const railing = (front) => {
    ctx.strokeStyle = env.tint(iron.map((v) => v * (front ? 0.85 : 1.25)))
    ctx.lineWidth = Math.max(0.7, tall * 0.0042)
    ctx.beginPath()
    for (let k = 0; k <= 10; k++) post(k / 10 * Math.PI, front)
    for (const up of [0.046, 0.025]) {
      const py = deck - tall * up
      ctx.moveTo(x + (front ? -1 : 1) * wide * 0.96, py)
      ctx.ellipse(x, py, wide * 0.96, bow(deck, wide), 0, front ? Math.PI : 0, front ? 2 * Math.PI : Math.PI)
    }
    ctx.stroke()
  }
  // From below we see under the gallery, with the tower coming up in front.
  disc(body, wide, env.tint(iron.map((v) => v * 0.55)))
  // The wall, on a course of darker stone that meets the ground.
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x - foot * 1.2, body - tall * 0.1)
  for (let k = 0; k <= 16; k++) { const px = x + foot * lerp(-1.2, 1.2, k / 16); ctx.lineTo(px, lie(px) + tall * 0.012) }
  ctx.lineTo(x + foot * 1.2, body - tall * 0.1)
  ctx.clip()
  turned(body, y + tall * 0.10, half, [250, 249, 243])
  turned(y - tall * 0.014, y + tall * 0.10, () => foot * 1.12, [168, 166, 160])
  ctx.restore()
  yield
  turned(lerp(body, y, 0.25), lerp(body, y, 0.51), half, [206, 58, 50])
  // Courses of stone, and what the weather has run down it.
  ctx.lineWidth = Math.max(0.5, tall * 0.0022)
  ctx.strokeStyle = env.tint([60, 62, 70], 0, 0.13)
  for (let k = 1; k < 24; k++) {
    const py = lerp(body, y, k / 24)
    ctx.beginPath()
    arc(py, half(py))
    ctx.stroke()
  }
  for (const [k, from, long] of [[-0.62, 0, 0.16], [-0.18, 0, 0.09], [0.34, 0, 0.20], [0.70, 0, 0.11], [-0.40, 0.51, 0.15], [0.52, 0.51, 0.20]]) {
    const [ya, yb] = [lerp(body, y, from), lerp(body, y, from + long)]
    const g = ctx.createLinearGradient(0, ya, 0, yb)
    g.addColorStop(0, env.tint([112, 78, 58], 0, 0.30))
    g.addColorStop(1, env.tint([112, 78, 58], 0, 0))
    ctx.fillStyle = g
    ctx.fillRect(x + half(ya) * k - tall * 0.004, ya - bow(ya, half(ya)) * 0.8, tall * 0.008, yb - ya)
  }
  // Deep windows, one above the other, and the door.
  const opening = (py, k, w, high, color) => {
    const mid = x + half(py) * k
    const arch = (r, up, fill) => {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.moveTo(mid - r, py)
      ctx.lineTo(mid - r, py - up)
      ctx.ellipse(mid, py - up, r, r, 0, Math.PI, 2 * Math.PI)
      ctx.lineTo(mid + r, py)
      ctx.fill()
    }
    arch(w * 1.55, high, env.tint([222, 220, 212], 0))
    arch(w, high, env.tint([34, 42, 52]))
    ctx.fillStyle = color
    ctx.fillRect(mid - w * 0.45, py - high, w * 1.45, high)
    ctx.fillStyle = env.tint([255, 255, 250])
    ctx.fillRect(mid - w * 1.8, py - tall * 0.002, w * 3.6, tall * 0.007)
  }
  for (const at of [0.17, 0.42, 0.68]) opening(lerp(body, y, at), 0.16, tall * 0.0085, tall * 0.026, env.lamps > 0.3 ? 'rgb(236,190,110)' : env.tint([84, 104, 122]))
  opening(y + tall * 0.004, 0.24, tall * 0.017, tall * 0.052, env.tint([112, 48, 40]))
  yield

  // Brackets, then the lamp room standing on the gallery.
  ctx.fillStyle = env.tint(iron.map((v) => v * 0.8))
  for (let k = 0; k <= 6; k++) {
    const a = lerp(0.12, 0.88, k / 6) * Math.PI
    const [c, up] = [Math.cos(a), Math.sin(a)]
    ctx.beginPath()
    ctx.moveTo(x + c * neck, body + tall * 0.030 - up * bow(body, neck))
    ctx.lineTo(x + c * wide * 0.92, body - up * bow(body, wide) * 0.92)
    ctx.lineTo(x + c * neck, body - up * bow(body, neck))
    ctx.fill()
  }
  railing(false)
  const eave = top + tall * 0.078
  const room = neck * 0.74
  disc(eave, neck * 1.04, env.tint([70, 26, 26]))
  turned(eave, deck, () => room, [150, 178, 194])
  // The lens, and the light in it.
  ctx.fillStyle = env.tint([214, 228, 224])
  ctx.beginPath()
  ctx.ellipse(x, lampAt(y, tall), room * 0.42, tall * 0.026, 0, 0, 6.29)
  ctx.fill()
  ctx.fillStyle = `rgba(255,236,176,${env.lamps})`
  ctx.beginPath()
  arc(eave, room)
  ctx.lineTo(x + room, deck)
  arc(deck, room, true)
  ctx.fill()
  turned(deck - tall * 0.022, deck, () => room * 1.03, [238, 236, 228])
  ctx.strokeStyle = env.tint(iron)
  ctx.lineWidth = Math.max(0.8, tall * 0.0055)
  ctx.beginPath()
  for (let k = 0; k <= 5; k++) {
    const a = k / 5 * Math.PI
    const [px, up] = [x + Math.cos(a) * room, Math.sin(a) * bow(eave, room)]
    ctx.moveTo(px, eave - up)
    ctx.lineTo(px, deck - tall * 0.02 - up)
  }
  ctx.stroke()
  turned(deck, body, () => wide, iron.map((v) => v * 1.25))
  railing(true)

  // The cap: a dome with ribs, a ball and a rod.
  const dome = (k) => {
    ctx.moveTo(x + neck * 1.04 * k, eave - bow(eave, neck * 1.04) * Math.sqrt(1 - k * k))
    ctx.quadraticCurveTo(x + neck * 0.80 * k, top + tall * 0.022, x, top + tall * 0.006)
  }
  for (let j = 0; j < 20; j++) {
    const k = j / 10 - 1
    ctx.fillStyle = env.tint([204, 58, 50].map((v) => v * roundLight(k + 0.05)))
    ctx.beginPath()
    dome(k)
    ctx.quadraticCurveTo(x + neck * 0.80, top + tall * 0.022, x + neck * 1.04, eave)
    ctx.ellipse(x, eave, neck * 1.04, bow(eave, neck * 1.04), 0, 2 * Math.PI, Math.PI + Math.acos(-k), true)
    ctx.fill()
  }
  ctx.strokeStyle = env.tint([92, 26, 26], 0, 0.55)
  ctx.lineWidth = Math.max(0.5, tall * 0.003)
  ctx.beginPath()
  for (const k of [-0.75, -0.3, 0.25, 0.7]) dome(k)
  ctx.stroke()
  ctx.strokeStyle = ctx.fillStyle = env.tint(iron)
  ctx.beginPath()
  ctx.moveTo(x, top)
  ctx.lineTo(x, top - tall * 0.045)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, top, tall * 0.009, 0, 6.29)
  ctx.fill()
  yield

  // Grass grown up against the walls.
  const rand = seeded(9)
  ctx.lineWidth = Math.max(0.8, tall * 0.005)
  for (const color of [[66, 104, 40], [96, 132, 56]]) {
    ctx.strokeStyle = env.tint(color.map((v) => lerp(v, 232, ground * 0.9)))
    ctx.beginPath()
    for (let k = 0; k < 90; k++) {
      const gx = x + rand(-foot * 1.3, foot + s * 1.9)
      const gy = lie(gx) + tall * rand(0.018, 0.032)
      ctx.moveTo(gx, gy)
      ctx.lineTo(gx + tall * rand(-0.008, 0.012), gy - tall * rand(0.014, 0.034))
    }
    ctx.stroke()
  }
}

/** The light itself, sweeping round: long side on, a flash as it comes past us. */
function beams(ctx, env, x, y, tall) {
  const on = env.lamps
  if (on < 0.02) return
  const lampY = lampAt(y, tall)
  const turn = env.time * 0.75
  const reach = env.h * 0.85
  for (const a of [turn, turn + Math.PI]) {
    const c = Math.cos(a)
    const alpha = on * lerp(0.26, 0.60, clamp(env.fog * 1.4)) * (0.35 + 0.65 * Math.max(0, Math.sin(a) * 0.5 + 0.5))
    const from = x + c * tall * 0.041
    const end = x + c * reach
    const beam = ctx.createLinearGradient(from, 0, end, 0)
    beam.addColorStop(0, `rgba(255,244,208,${alpha})`)
    beam.addColorStop(0.35, `rgba(255,242,204,${alpha * 0.34})`)
    beam.addColorStop(1, 'rgba(255,240,200,0)')
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(from, lampY - tall * 0.016)
    ctx.lineTo(end, lampY - tall * 0.15)
    ctx.lineTo(end, lampY + tall * 0.11)
    ctx.lineTo(from, lampY + tall * 0.016)
    ctx.fill()
  }
  const flash = Math.max(0, Math.sin(turn)) ** 24 + Math.max(0, -Math.sin(turn)) ** 24
  glowAt(ctx, x, lampY, tall * lerp(0.20, 0.62, flash), [255, 240, 196], on * lerp(0.6, 0.95, flash))
}

function grass(ctx, env, blades, spot, warm) {
  const { w, h } = env
  const push = clamp(env.gust / 60)
  const base = warm ? [[120, 140, 62], [170, 176, 92]] : [[84, 112, 54], [142, 150, 82]]
  base.forEach((color, half) => {
    ctx.strokeStyle = env.tint(color.map((v) => lerp(v, 236, clamp(env.ground) * 0.6)))
    ctx.lineWidth = Math.max(0.8, h * 0.0016)
    ctx.beginPath()
    blades.forEach(([dx, down, len, tilt], k) => {
      if ((k & 1) !== half) return
      const x = w / 2 + (spot + dx) * h
      const y = h * (1 - shoreAt(spot + dx, env.horizon, spot, warm) + down)
      const lean = tilt + push * 0.9 + Math.sin(env.time * lerp(1.2, 5, push) + dx * 40) * lerp(0.05, 0.16, push)
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + lean * len * h * 0.25, y - len * h * 0.7, x + lean * len * h, y - len * h * (1 - Math.min(0.5, Math.abs(lean) * 0.3)))
    })
    ctx.stroke()
  })
}

export function coast({ wide, palms }) {
  const layout = wide ? 'wide' : 'tall'
  const at = pierShape(layout)
  const rand = seeded(palms ? 88 : 61)
  const warm = palms ? 1 : 0
  // Tufts along the dune, in clumps.
  const blades = Array.from({ length: 16 }, () => [rand(-0.13, wide ? 0.75 : 0.10), rand(0.006, 0.030)])
    .flatMap(([dx, down]) => Array.from({ length: 11 }, () => [dx + rand(-0.011, 0.011), down, rand(0.012, 0.030), rand(-0.5, 0.5)]))
  // Where the beach rises, from the middle in view heights. The lighthouse stands back from
  // the edge of its headland.
  const spot = (aspect) => (SPOT[layout] - 0.5) * aspect - (palms ? 0 : 0.085)
  const ground = ({ w, h, horizon }, across) => h * (1 - shoreAt(((across - 0.5) * w) / h, horizon, spot(w / h), warm))
  const tower = (env) => [SPOT[layout] * env.w, ground(env, SPOT[layout]) + env.h * 0.004, env.h * 0.285]
  const rows = (aspect, horizon) => rowsOf(at, { aspect, horizon, spot: spot(aspect), warm })
  const built = keptLayer(0.18, 0.98, function* (ctx, env) {
    yield* drawPier(ctx, env, at, spot(env.w / env.h), warm, rows(env.w / env.h, env.horizon))
    if (!palms) yield* drawLighthouse(ctx, env, (px) => ground(env, px / env.w), ...tower(env))
  })
  return {
    spot,
    warm,
    legs: (horizon, aspect) => legsOf(at, horizon, rows(aspect, horizon)),
    step() {},
    draw(ctx, env) {
      const { w, h, horizon } = env
      built(ctx, env)
      // The light of the pier's lamps, which are drawn with it.
      for (let k = 0; k < BAYS; k++) {
        if (!lit(k)) continue
        const [a, b, size] = at(k / BAYS + POST.deep / 2, POST.edge, DECK)
        const [x, y] = [w / 2 + a * h, h * (1 - horizon) - (b + size * LANTERN) * h]
        glowAt(ctx, x, y, Math.max(5, size * h * 0.27), [255, 214, 140], env.lamps * 0.95)
      }
      if (palms) PALMS[layout].forEach(([across, tall, lean], k) => palm(ctx, env, across * w, ground(env, across) + h * 0.016, tall * h, lean, k * 2.1 + 1))
      else beams(ctx, env, ...tower(env))
      grass(ctx, env, blades, spot(w / h), warm)
    },
  }
}
