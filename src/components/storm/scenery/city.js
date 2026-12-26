// A city beyond a park: a downtown that lights up at dusk, steam that follows the wind, and
// trees in front that sway. Made up rather than any one skyline.
import { building, downtown } from './downtown'
import { clamp, glowAt, keptLayer, lerp, plume, seeded } from './shared'

// Where downtown stands, across the view.
const CENTER = { tall: 0.79, wide: 0.532 }
// Park trees: [across, height], back to front.
const TREES = {
  tall: [[0.33, 0.024], [0.40, 0.034], [0.45, 0.026], [0.61, 0.030], [0.66, 0.022], [0.13, 0.034], [0.03, 0.060], [0.90, 0.044], [0.985, 0.078]],
  wide: [[0.21, 0.026], [0.235, 0.036], [0.255, 0.028], [0.36, 0.030], [0.38, 0.022], [0.445, 0.034], [0.465, 0.048], [0.65, 0.030], [0.70, 0.046], [0.72, 0.034], [0.83, 0.036], [0.845, 0.026], [0.055, 0.044], [0.015, 0.074], [0.075, 0.030], [0.605, 0.062], [0.625, 0.040], [0.94, 0.046], [0.975, 0.082]],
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
  const white = clamp(env.trees * 1.2) * 0.85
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
  let blocks = null
  let shape = 0
  const towers = (env) => {
    const aspect = env.w / env.h
    if (!blocks || Math.abs(aspect - shape) > 0.01) { blocks = downtown(wide, aspect); shape = aspect }
    return blocks
  }
  // The hill in front hides their feet.
  const aboveHill = (ctx, env) => {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(env.w, 0)
    for (let k = 40; k >= 0; k--) ctx.lineTo((env.w * k) / 40, env.hill((env.w * k) / 40))
    ctx.clip()
  }
  const layer = (draw, always) => keptLayer(0.16, 0.68, function* paint(ctx, env) {
    aboveHill(ctx, env)
    const foot = env.h * (1 - env.horizon + 0.03)
    for (const t of towers(env)) {
      draw(ctx, env, t, foot)
      yield
    }
  }, always)
  const buildings = layer((ctx, env, t, foot) => building(ctx, env, t, foot, false))
  const lights = layer((ctx, env, t, foot) => building(ctx, env, t, foot, true), true)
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
        glowAt(ctx, CENTER[layout] * w, h * (1 - env.horizon), h * 0.42, [255, 190, 120], env.lamps * lerp(0.20, 0.32, env.cloud))
        ctx.restore()
      }
      buildings(ctx, env)
      if (env.lamps > 0.02) {
        ctx.globalAlpha = env.lamps * (1 - env.fog * 0.75)
        lights(ctx, env)
        ctx.globalAlpha = 1
      }
      const foot = h * (1 - env.horizon + 0.03)
      const tallest = blocks.filter((t) => t.near).sort((a, b) => b.tall - a.tall)
      // Aircraft lamps on the tallest, and steam off two roofs.
      const blink = Math.max(0, Math.sin(env.time * 2.2)) ** 3
      tallest.slice(0, 2).forEach((t) => {
        glowAt(ctx, (t.x + t.w / 2) * h, foot - (t.tall + (t.kind === 'stone' ? 0.050 : 0.006)) * h, h * 0.014, [255, 70, 56], env.lamps * blink * (1 - env.fog * 0.6))
      })
      tallest.filter((t) => t.kind === 'slab').slice(0, 2).forEach((t, k) => {
        plume(ctx, env, (t.x + t.w * 0.7) * h, foot - t.tall * h, h * 0.007, 0.42, k * 0.37)
      })
      trees.forEach(([across, tall, puffs]) => tree(ctx, env, across * w, tall * h, puffs))
    },
  }
}
