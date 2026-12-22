// The shore: a pier running out to sea, and palms that bend with the gusts, or on a cold
// coast a lighthouse. The sea and its waves are the shader's.
import { clamp, glowAt, keptLayer, lerp, seeded, shoreAt } from './shared'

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
const WOOD = [134, 104, 78]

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

function drawPier(ctx, env, at) {
  const { w, h, horizon } = env
  const px = (u, edge, y) => { const [a, b] = at(u, edge, y); return [w / 2 + a * h, h * (1 - horizon) - b * h] }
  const size = (u) => at(u, 0, 0)[2] * h
  const far = (u) => 0.05 + 0.34 * u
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

  // The house at the end, on legs of its own.
  const [hx, hy] = px(1, 0, DECK)
  const s = size(1) * 1.25
  const f = far(1) * 0.8
  for (const k of [-0.52, -0.26, 0, 0.26, 0.52]) line([hx + s * k, hy], [hx + s * k, px(1, 0, -0.02)[1]], s * 0.05, env.tint(WOOD.map((v) => v * 0.56), f))
  quad([[hx - s * 0.72, hy - s * 0.02], [hx + s * 0.72, hy - s * 0.02], [hx + s * 0.72, hy + s * 0.06], [hx - s * 0.72, hy + s * 0.06]], env.tint(WOOD, f))
  quad([[hx - s * 0.6, hy], [hx - s * 0.6, hy - s * 0.52], [hx + s * 0.6, hy - s * 0.52], [hx + s * 0.6, hy]], env.tint([226, 220, 206], f))
  quad([[hx + s * 0.2, hy], [hx + s * 0.2, hy - s * 0.52], [hx + s * 0.6, hy - s * 0.52], [hx + s * 0.6, hy]], env.tint([186, 184, 178], f))
  const roof = env.ground > 0.25 ? [232, 238, 246] : [176, 84, 62]
  quad([[hx - s * 0.74, hy - s * 0.50], [hx - s * 0.36, hy - s * 0.94], [hx + s * 0.36, hy - s * 0.94], [hx + s * 0.74, hy - s * 0.50]], env.tint(roof, f))
  for (const k of [-0.44, -0.18, 0.08, 0.34]) {
    ctx.fillStyle = env.tint([74, 96, 114], f)
    ctx.fillRect(hx + s * k, hy - s * 0.38, s * 0.14, s * 0.18)
    ctx.fillStyle = `rgba(255,208,120,${env.lamps})`
    ctx.fillRect(hx + s * k, hy - s * 0.38, s * 0.14, s * 0.18)
  }

  // Under the deck: legs, far to near, braced in pairs.
  for (let k = BAYS; k >= 0; k--) {
    const u = k / BAYS
    const t = size(u)
    const c = env.tint(WOOD.map((v) => v * 0.56), far(u))
    for (const edge of [-1, 1]) line(px(u, edge, DECK), px(u, edge, -0.02), t * 0.058, c)
    line(px(u, -1, DECK - 0.10), px(u, 1, 0.20), t * 0.020, c)
    line(px(u, 1, DECK - 0.10), px(u, -1, 0.20), t * 0.020, c)
  }
  for (let k = BAYS - 1; k >= 0; k--) {
    const [u, v] = [k / BAYS, (k + 1) / BAYS]
    const mid = far((u + v) / 2)
    quad([px(u, -1, DECK), px(v, -1, DECK), px(v, 1, DECK), px(u, 1, DECK)], env.tint(WOOD.map((c) => c * 0.40), mid))
    quad([px(u, 1, DECK - 0.05), px(v, 1, DECK - 0.05), px(v, 1, DECK + 0.03), px(u, 1, DECK + 0.03)], env.tint(WOOD, mid))
    // Rails, the far side fainter.
    for (const [edge, shade] of [[-1, 0.72], [1, 1.12]]) {
      const c = env.tint(WOOD.map((n) => n * shade), mid)
      line(px(u, edge, DECK + 0.21), px(v, edge, DECK + 0.21), size(u) * 0.018, c)
      line(px(u, edge, DECK + 0.12), px(v, edge, DECK + 0.12), size(u) * 0.010, c)
      line(px(u, edge, DECK), px(u, edge, DECK + 0.22), size(u) * 0.020, c)
    }
    if (env.ground > 0.25) line(px(u, 1, DECK + 0.225), px(v, 1, DECK + 0.225), size(u) * 0.016, env.tint([240, 245, 252], mid))
    if (k % 3 === 1) line(px(u, 1, DECK), px(u, 1, DECK + 0.56), size(u) * 0.022, env.tint([64, 70, 78], mid))
  }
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

function lighthouse(ctx, env, x, y, tall) {
  const top = y - tall
  const [foot, neck] = [tall * 0.088, tall * 0.056]
  const body = y - tall * 0.80
  const half = (py) => lerp(neck, foot, (py - body) / (y - body))
  const on = env.lamps
  const lampY = top + tall * 0.115

  // The beam, sweeping round: long side on, a flash as it comes past us.
  if (on > 0.02) {
    const turn = env.time * 0.75
    const reach = env.h * 0.85
    for (const a of [turn, turn + Math.PI]) {
      const c = Math.cos(a)
      const alpha = on * lerp(0.26, 0.60, clamp(env.fog * 1.4)) * (0.35 + 0.65 * Math.max(0, Math.sin(a) * 0.5 + 0.5))
      const end = x + c * reach
      const beam = ctx.createLinearGradient(x, 0, end, 0)
      beam.addColorStop(0, `rgba(255,244,208,${alpha})`)
      beam.addColorStop(0.35, `rgba(255,242,204,${alpha * 0.34})`)
      beam.addColorStop(1, 'rgba(255,240,200,0)')
      ctx.fillStyle = beam
      ctx.beginPath()
      ctx.moveTo(x, lampY - tall * 0.016)
      ctx.lineTo(end, lampY - tall * 0.15)
      ctx.lineTo(end, lampY + tall * 0.11)
      ctx.lineTo(x, lampY + tall * 0.016)
      ctx.fill()
    }
  }

  // The keeper's house.
  const s = tall * 0.24
  const hx = x + foot + s * 0.40
  const roof = env.ground > 0.25 ? [234, 240, 248] : [150, 62, 52]
  ctx.fillStyle = env.tint([232, 232, 226])
  ctx.fillRect(hx - s * 0.5, y - s * 0.46, s * 1.25, s * 0.6)
  ctx.fillStyle = env.tint([184, 190, 196])
  ctx.fillRect(hx - s * 0.5, y - s * 0.46, s * 0.30, s * 0.6)
  ctx.fillStyle = env.tint(roof)
  ctx.beginPath()
  ctx.moveTo(hx - s * 0.60, y - s * 0.44)
  ctx.lineTo(hx - s * 0.32, y - s * 0.86)
  ctx.lineTo(hx + s * 0.62, y - s * 0.86)
  ctx.lineTo(hx + s * 0.86, y - s * 0.44)
  ctx.fill()
  for (const k of [-0.06, 0.34]) {
    ctx.fillStyle = env.tint([70, 88, 104])
    ctx.fillRect(hx + s * k, y - s * 0.32, s * 0.17, s * 0.18)
    ctx.fillStyle = `rgba(255,204,116,${on})`
    ctx.fillRect(hx + s * k, y - s * 0.32, s * 0.17, s * 0.18)
  }

  const g = ctx.createLinearGradient(x - foot, 0, x + foot, 0)
  g.addColorStop(0, env.tint([150, 160, 174]))
  g.addColorStop(0.65, env.tint([252, 252, 248]))
  g.addColorStop(1, env.tint([206, 210, 214]))
  const red = ctx.createLinearGradient(x - foot, 0, x + foot, 0)
  red.addColorStop(0, env.tint([128, 34, 36]))
  red.addColorStop(0.65, env.tint([214, 62, 54]))
  red.addColorStop(1, env.tint([170, 46, 44]))
  const band = (a, b, fill) => {
    const [ya, yb] = [lerp(body, y, a), lerp(body, y, b)]
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.moveTo(x - half(ya), ya)
    ctx.lineTo(x + half(ya), ya)
    ctx.lineTo(x + half(yb), yb + (b === 1 ? tall * 0.03 : 0))
    ctx.lineTo(x - half(yb), yb + (b === 1 ? tall * 0.03 : 0))
    ctx.fill()
  }
  band(0, 1, g)
  band(0.24, 0.50, red)
  ctx.fillStyle = env.tint([56, 72, 88])
  for (const k of [0.13, 0.62]) ctx.fillRect(x - tall * 0.009, lerp(body, y, k), tall * 0.018, tall * 0.034)

  // Gallery, lamp room and cap.
  ctx.fillStyle = env.tint([44, 50, 58])
  ctx.fillRect(x - neck * 1.42, body - tall * 0.012, neck * 2.84, tall * 0.022)
  ctx.fillStyle = env.tint([148, 178, 196])
  ctx.fillRect(x - neck * 0.74, top + tall * 0.07, neck * 1.48, tall * 0.12)
  ctx.fillStyle = `rgba(255,236,176,${on})`
  ctx.fillRect(x - neck * 0.74, top + tall * 0.07, neck * 1.48, tall * 0.12)
  ctx.strokeStyle = env.tint([44, 50, 58])
  ctx.lineWidth = Math.max(0.8, tall * 0.006)
  ctx.beginPath()
  for (const k of [-0.74, -0.25, 0.25, 0.74]) { ctx.moveTo(x + neck * k, top + tall * 0.07); ctx.lineTo(x + neck * k, body) }
  for (let k = -1.36; k <= 1.37; k += 0.34) { ctx.moveTo(x + neck * k, body - tall * 0.045); ctx.lineTo(x + neck * k, body) }
  ctx.moveTo(x - neck * 1.36, body - tall * 0.045)
  ctx.lineTo(x + neck * 1.36, body - tall * 0.045)
  ctx.stroke()
  ctx.fillStyle = red
  ctx.beginPath()
  ctx.moveTo(x - neck * 0.96, top + tall * 0.075)
  ctx.quadraticCurveTo(x - neck * 0.5, top + tall * 0.018, x, top)
  ctx.quadraticCurveTo(x + neck * 0.5, top + tall * 0.018, x + neck * 0.96, top + tall * 0.075)
  ctx.fill()
  const flash = Math.max(0, Math.sin(env.time * 0.75)) ** 24 + Math.max(0, -Math.sin(env.time * 0.75)) ** 24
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
  const pier = keptLayer(0.38, 0.78, (ctx, env) => drawPier(ctx, env, at))
  const rand = seeded(palms ? 88 : 61)
  const warm = palms ? 1 : 0
  // Tufts along the dune, in clumps.
  const blades = Array.from({ length: 16 }, () => [rand(-0.13, wide ? 0.75 : 0.10), rand(0.006, 0.030)])
    .flatMap(([dx, down]) => Array.from({ length: 11 }, () => [dx + rand(-0.011, 0.011), down, rand(0.012, 0.030), rand(-0.5, 0.5)]))
  // Where the beach rises, from the middle in view heights. The lighthouse stands back from
  // the edge of its headland.
  const spot = (aspect) => (SPOT[layout] - 0.5) * aspect - (palms ? 0 : 0.055)
  return {
    spot,
    warm,
    step() {},
    draw(ctx, env) {
      const { w, h, horizon } = env
      pier(ctx, env)
      // The pier's lamps.
      for (let k = 0; k < BAYS; k++) {
        if (k % 3 !== 1) continue
        const [a, b, size] = at(k / BAYS, 1, DECK + 0.57)
        const [x, y] = [w / 2 + a * h, h * (1 - horizon) - b * h]
        ctx.fillStyle = env.tint([240, 236, 220], 0.1)
        ctx.beginPath()
        ctx.arc(x, y, Math.max(0.8, size * h * 0.030), 0, 6.29)
        ctx.fill()
        glowAt(ctx, x, y, Math.max(5, size * h * 0.27), [255, 214, 140], env.lamps * 0.95)
      }
      const sand = (across) => h * (1 - shoreAt(((across - 0.5) * w) / h, horizon, spot(w / h), warm))
      if (palms) PALMS[layout].forEach(([across, tall, lean], k) => palm(ctx, env, across * w, sand(across) + h * 0.016, tall * h, lean, k * 2.1 + 1))
      else lighthouse(ctx, env, SPOT[layout] * w, sand(SPOT[layout]) + h * 0.004, h * 0.285)
      grass(ctx, env, blades, spot(w / h), warm)
    },
  }
}
