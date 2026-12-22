// A city beyond a park: glass towers that light up at dusk, steam that follows the wind, and
// trees in front that sway. Made up rather than any one skyline.
import { clamp, glowAt, keptLayer, lerp, plume, seeded } from './shared'

const GLASS = [[92, 150, 190], [112, 172, 204], [74, 122, 164], [132, 182, 202], [84, 138, 160]]
const STONE = [[176, 164, 148], [150, 126, 112], [188, 182, 172], [138, 120, 114]]

// Where the towers stand tallest: [across, height, spread], in widths and view heights.
const PEAKS = {
  tall: [[0.80, 0.20, 0.17], [0.20, 0.035, 0.16]],
  wide: [[0.545, 0.215, 0.075], [0.80, 0.13, 0.09], [0.16, 0.045, 0.10], [0.35, 0.035, 0.05]],
}
const HERO = { tall: 0.80, wide: 0.545 }
// Park trees: [across, height], back to front.
const TREES = {
  tall: [[0.33, 0.024], [0.40, 0.034], [0.45, 0.026], [0.61, 0.030], [0.66, 0.022], [0.13, 0.034], [0.03, 0.060], [0.90, 0.044], [0.985, 0.078]],
  wide: [[0.21, 0.026], [0.235, 0.036], [0.255, 0.028], [0.36, 0.030], [0.38, 0.022], [0.445, 0.034], [0.465, 0.048], [0.65, 0.030], [0.70, 0.046], [0.72, 0.034], [0.83, 0.036], [0.845, 0.026], [0.055, 0.044], [0.015, 0.074], [0.075, 0.030], [0.605, 0.062], [0.625, 0.040], [0.94, 0.046], [0.975, 0.082]],
}

function skyline(wide, aspect) {
  const rand = seeded(wide ? 41 : 23)
  const layout = wide ? 'wide' : 'tall'
  const rise = (x) => PEAKS[layout].reduce((sum, [at, tall, spread]) => sum + tall * Math.exp(-(((x - at) / spread) ** 2)), 0)
  // Three rows, the far one tallest and faintest.
  return [[0.36, 1.10, 0.085], [0.17, 0.92, 0.062], [0.04, 0.52, 0.045]].map(([far, scale, base], row) => {
    const towers = []
    for (let x = -0.03 * aspect - rand(0, 0.03); x < 1.03 * aspect;) {
      const wideBy = rand(0.030, 0.058) * (row === 2 ? 1.15 : 1)
      const mid = (x + wideBy / 2) / aspect
      const glass = rand() < (row === 2 ? 0.45 : 0.72)
      towers.push({
        x, far, glass,
        w: wideBy,
        tall: base * rand(0.55, 1.1) + rise(mid) * scale * rand(0.55, 1.05),
        color: glass ? GLASS[Math.floor(rand(0, GLASS.length))] : STONE[Math.floor(rand(0, STONE.length))],
        top: Math.floor(rand(0, 5)),
        seed: Math.floor(rand(1, 9999)),
      })
      x += wideBy * rand(0.80, 1.22)
    }
    if (row === 1) towers.push({ x: HERO[layout] * aspect - 0.031, w: 0.062, tall: 0.275, far: 0.09, glass: true, color: [104, 168, 206], top: 5, seed: 7 })
    return towers
  })
}

const FLOOR = 0.0088

function outline(ctx, t, h, foot) {
  const [x, w, y] = [t.x * h, t.w * h, foot - t.tall * h]
  ctx.beginPath()
  if (t.top === 1) {           // a slanted roof
    ctx.moveTo(x, y + w * 0.34); ctx.lineTo(x + w, y)
  } else if (t.top === 2) {    // a rounded one
    ctx.moveTo(x, y + w * 0.30); ctx.quadraticCurveTo(x + w * 0.5, y - w * 0.12, x + w, y + w * 0.30)
  } else if (t.top === 3) {    // steps in
    const s = Math.min(w * 0.6, t.tall * h * 0.2)
    ctx.moveTo(x, y + s); ctx.lineTo(x + w * 0.16, y + s); ctx.lineTo(x + w * 0.16, y); ctx.lineTo(x + w * 0.84, y); ctx.lineTo(x + w * 0.84, y + s); ctx.lineTo(x + w, y + s)
  } else if (t.top === 5) {    // the tall one: tapers to a crown
    ctx.moveTo(x, y + w * 1.5); ctx.lineTo(x + w * 0.14, y + w * 0.34); ctx.lineTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.86, y + w * 0.34); ctx.lineTo(x + w, y + w * 1.5)
  } else {
    ctx.moveTo(x, y); ctx.lineTo(x + w, y)
  }
  ctx.lineTo(x + w, foot + h * 0.06)
  ctx.lineTo(x, foot + h * 0.06)
  ctx.closePath()
}

function tower(ctx, env, t, foot) {
  const { h } = env
  const [x, w, y] = [t.x * h, t.w * h, foot - t.tall * h]
  ctx.save()
  if (t.top === 5 || (t.top === 0 && t.tall > 0.13)) {
    ctx.strokeStyle = env.tint([150, 164, 176], t.far)
    ctx.lineWidth = Math.max(1, w * 0.045)
    ctx.beginPath()
    ctx.moveTo(x + w / 2, y + 2)
    ctx.lineTo(x + w / 2, y - w * (t.top === 5 ? 1.0 : 0.55))
    ctx.stroke()
  }
  outline(ctx, t, h, foot)
  const g = ctx.createLinearGradient(0, y, 0, foot)
  // Glass gives back the sky it faces: bright at the top, deep at the foot.
  const sky = (by) => t.color.map((v, k) => lerp(v, [226, 244, 255][k], by))
  g.addColorStop(0, env.tint(sky(t.glass ? 0.44 : 0.10), t.far))
  g.addColorStop(0.55, env.tint(sky(t.glass ? 0.10 : 0), t.far))
  g.addColorStop(1, env.tint(t.color.map((v) => v * 0.74), Math.min(1, t.far + 0.10)))
  ctx.fillStyle = g
  ctx.fill()
  ctx.clip()

  // Floors and windows.
  const step = FLOOR * h
  if (t.glass) {
    ctx.strokeStyle = env.tint([34, 62, 92], t.far, 0.26)
    ctx.lineWidth = Math.max(0.5, step * 0.16)
    ctx.beginPath()
    for (let fy = y + step; fy < foot; fy += step) { ctx.moveTo(x, fy); ctx.lineTo(x + w, fy) }
    for (let fx = x + step * 1.4; fx < x + w - 1; fx += step * 1.4) { ctx.moveTo(fx, y); ctx.lineTo(fx, foot) }
    ctx.stroke()
    ctx.fillStyle = env.tint([255, 255, 255], t.far, 0.13)
    ctx.beginPath()
    ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w * 1.1, y); ctx.lineTo(x + w * 0.55, foot); ctx.lineTo(x, foot)
    ctx.fill()
  } else {
    ctx.fillStyle = env.tint([58, 74, 92], t.far, 0.62)
    for (let fy = y + step * 1.2; fy < foot; fy += step * 1.25) {
      for (let fx = x + step * 0.7; fx < x + w - step * 0.7; fx += step * 1.15) ctx.fillRect(fx, fy, step * 0.52, step * 0.66)
    }
  }
  // The side in shade.
  ctx.fillStyle = env.tint([12, 30, 56], t.far, 0.24)
  ctx.fillRect(x, y - w, w * 0.24, foot - y + w * 2)
  // Snow along the top.
  if (env.ground > 0.2 && t.top !== 5) {
    ctx.fillStyle = env.tint([240, 246, 252], t.far, clamp(env.ground))
    ctx.fillRect(x, y - 1, w, Math.max(1, step * 0.45))
  }
  ctx.restore()
}

// The lit windows, kept apart so they can come up with the dark.
function windows(ctx, env, t, foot) {
  const { h } = env
  const [x, w, y] = [t.x * h, t.w * h, foot - t.tall * h]
  const rand = seeded(t.seed)
  const step = FLOOR * h
  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  outline(ctx, t, h, foot)
  ctx.fillStyle = '#000'
  ctx.fill()
  ctx.globalCompositeOperation = 'source-over'
  ctx.clip()
  const across = step * (t.glass ? 1.4 : 1.15)
  const from = t.top === 5 ? w * 0.5 : t.top === 0 || t.top === 4 ? step * 0.5 : w * 0.36
  const busy = rand(0.20, 0.52)
  const faint = 1 - t.far * 1.15
  for (let fy = y + from; fy < foot + h * 0.02; fy += step * (t.glass ? 1 : 1.25)) {
    // Whole floors are on or off together, more than not.
    const floor = rand() < 0.22 ? 0.85 : busy * rand(0.3, 1.2)
    for (let fx = x + across * 0.16; fx < x + w - across * 0.6; fx += across) {
      if (rand() > floor) continue
      const warm = rand()
      ctx.fillStyle = warm < 0.62 ? `rgba(255,214,140,${faint * rand(0.55, 1)})` : warm < 0.9 ? `rgba(255,240,206,${faint * rand(0.5, 0.95)})` : `rgba(180,222,255,${faint * 0.8})`
      ctx.fillRect(fx, fy, across * 0.68, step * 0.60)
    }
  }
  ctx.restore()
}

function tree(ctx, env, x, tall, puffs) {
  const y = env.hill(x) + tall * 0.05
  const push = clamp(env.gust / 65)
  const bend = tall * (push * 0.16 + Math.sin(env.time * lerp(1, 2.8, push) + x) * lerp(0.012, 0.05, push))
  ctx.strokeStyle = env.tint([88, 66, 50])
  ctx.lineWidth = tall * 0.085
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo(x, y - tall * 0.2, x + bend * 0.2, y - tall * 0.45)
  ctx.stroke()
  const white = clamp(env.ground * 1.4) * 0.85
  for (const [color, dx, dy, size] of [[[34, 84, 42], 0, 0, 1], [[58, 118, 48], 0.045, -0.045, 0.82], [[94, 152, 58], 0.085, -0.095, 0.52]]) {
    ctx.fillStyle = env.tint(color.map((v) => lerp(v, 238, white * (size < 1 ? 1 : 0.35))), 0.03)
    ctx.beginPath()
    for (const [px, py, r] of puffs) {
      const up = 0.56 + py
      const cx = x + (px + dx) * tall + bend * up * up
      const cy = y - (up - dy) * tall
      ctx.moveTo(cx + r * size * tall, cy)
      ctx.arc(cx, cy, r * size * tall, 0, 6.29)
    }
    ctx.fill()
  }
}

export function city({ wide }) {
  const layout = wide ? 'wide' : 'tall'
  let rows = null
  let shape = 0
  const towers = (env) => {
    const aspect = env.w / env.h
    if (!rows || Math.abs(aspect - shape) > 0.01) { rows = skyline(wide, aspect); shape = aspect }
    return rows
  }
  const each = (env, draw) => {
    const foot = env.h * (1 - env.horizon + 0.03)
    for (const row of towers(env)) for (const t of row) draw(t, foot)
  }
  // The hill in front hides their feet.
  const aboveHill = (ctx, env) => {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(env.w, 0)
    for (let k = 40; k >= 0; k--) ctx.lineTo((env.w * k) / 40, env.hill((env.w * k) / 40))
    ctx.clip()
  }
  const layer = (draw) => keptLayer(0.16, 0.68, (ctx, env) => {
    ctx.save()
    aboveHill(ctx, env)
    each(env, (t, foot) => draw(ctx, env, t, foot))
    ctx.restore()
  })
  const buildings = layer(tower)
  const lights = layer(windows)
  const trees = TREES[layout].map((t, k) => {
    const rand = seeded(k * 31 + 9)
    // Broad at the bottom and uneven, the way a park tree fills out.
    return [...t, Array.from({ length: 13 }, (_, n) => {
      const a = (n / 13) * 6.28 + rand(-0.2, 0.2)
      const out = n % 3 ? rand(0.75, 1.1) : 0.4
      const low = Math.sin(a) < 0 ? 1.25 : 0.85
      return [Math.cos(a) * 0.30 * out * low, Math.sin(a) * 0.25 * out, rand(0.11, 0.19)]
    })]
  })
  return {
    step() {},
    draw(ctx, env) {
      const { w, h } = env
      // The city's own light in the air above it.
      if (env.lamps > 0.02) {
        ctx.save()
        aboveHill(ctx, env)
        glowAt(ctx, HERO[layout] * w, h * (1 - env.horizon), h * 0.42, [255, 190, 120], env.lamps * lerp(0.20, 0.32, env.cloud))
        ctx.restore()
      }
      buildings(ctx, env)
      if (env.lamps > 0.02) {
        ctx.globalAlpha = env.lamps * (1 - env.fog * 0.75)
        lights(ctx, env)
        ctx.globalAlpha = 1
      }
      const foot = h * (1 - env.horizon + 0.03)
      const tallest = [...rows[0], ...rows[1]].sort((a, b) => b.tall - a.tall)
      // Aircraft lamps on the tallest, and steam off two roofs.
      const blink = Math.max(0, Math.sin(env.time * 2.2)) ** 3
      tallest.slice(0, 3).forEach((t) => {
        const mast = t.top === 5 ? 1.0 : t.top === 0 && t.tall > 0.13 ? 0.55 : 0
        glowAt(ctx, (t.x + t.w / 2) * h, foot - (t.tall + t.w * mast) * h, h * 0.014, [255, 70, 56], env.lamps * blink * (1 - env.fog * 0.6))
      })
      tallest.filter((t) => t.top === 4 || t.top === 0).slice(0, 2).forEach((t, k) => {
        plume(ctx, env, (t.x + t.w * 0.7) * h, foot - t.tall * h, h * 0.007, 0.42, k * 0.37)
      })
      trees.forEach(([across, tall, puffs]) => tree(ctx, env, across * w, tall * h, puffs))
    },
  }
}
