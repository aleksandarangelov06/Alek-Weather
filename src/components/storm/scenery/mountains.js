// Mountain country: pines that bend with the gusts and a cabin whose smoke shows the wind.
// The peaks behind are the shader's.
import { clamp, glowAt, lerp, plume, seeded } from './shared'

// Snow buries only the lowest of a tree or a wall: the rest of its depth lifts them.
const footAt = (env, x) => lerp(env.hill(x), env.snowTop(x), 0.65)

// [across, height], in widths and view heights, back to front.
const PINES = {
  tall: [[0.24, 0.050], [0.30, 0.066], [0.60, 0.072], [0.66, 0.056], [0.03, 0.105], [0.11, 0.076], [0.74, 0.135], [0.97, 0.215], [0.86, 0.285]],
  wide: [[0.27, 0.060], [0.30, 0.080], [0.335, 0.056], [0.70, 0.085], [0.735, 0.120], [0.79, 0.075], [0.015, 0.150], [0.05, 0.100], [0.085, 0.066],
    [0.475, 0.110], [0.62, 0.190], [0.505, 0.180], [0.90, 0.170], [0.985, 0.260], [0.945, 0.210], [0.56, 0.315]],
}
const CABIN = { tall: 0.44, wide: 0.405 }
const TIERS = 10

function pine(ctx, env, x, tall, shape, near) {
  const y = footAt(env, x) + tall * 0.02
  const far = (1 - near) * 0.22
  const push = clamp(env.gust / 70)
  const bend = tall * (push * 0.13 + Math.sin(env.time * lerp(0.9, 2.3, push) + x) * lerp(0.006, 0.028, push))
  const at = (t) => x + bend * t * t
  const dark = env.tint([20, 52, 42], far)
  const lit = env.tint([50, 98, 60], far)
  const snow = env.trees > 0.08 ? env.tint([236, 243, 252], far, clamp(env.trees) ** 1.4 * 0.92) : null

  ctx.fillStyle = env.tint([72, 54, 42], far)
  ctx.fillRect(x - tall * 0.012, y - tall * 0.12, tall * 0.024, tall * 0.13)
  for (let k = 0; k < TIERS; k++) {
    const t = 0.07 + 0.86 * (k / TIERS)
    const top = Math.min(1, t + 0.20)
    const half = tall * 0.205 * (1 - t) ** 0.88 * shape[k]
    const cx = at(t)
    const y0 = y - tall * t
    const tip = [at(top), y - tall * top]
    // Boughs: a ragged lower edge that droops toward its ends.
    const side = (dir) => {
      ctx.quadraticCurveTo(cx + dir * half * 0.36, y0 - tall * 0.075, cx + dir * half, y0 + tall * 0.014)
      ctx.lineTo(cx + dir * half * 0.66, y0 - tall * 0.006)
      ctx.lineTo(cx + dir * half * 0.50, y0 + tall * 0.018)
      ctx.lineTo(cx + dir * half * 0.22, y0 - tall * 0.002)
      ctx.lineTo(cx, y0 + tall * 0.014)
    }
    for (const [color, dir] of [[dark, -1], [lit, 1]]) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(...tip)
      side(dir)
      ctx.fill()
    }
    if (snow) {
      ctx.fillStyle = snow
      ctx.beginPath()
      ctx.moveTo(...tip)
      ctx.quadraticCurveTo(cx + half * 0.36, y0 - tall * 0.075, cx + half * 0.96, y0 + tall * 0.010)
      ctx.quadraticCurveTo(cx + half * 0.3, y0 - tall * 0.030, cx, y0 - tall * 0.045)
      ctx.quadraticCurveTo(cx - half * 0.3, y0 - tall * 0.030, cx - half * 0.90, y0 + tall * 0.008)
      ctx.quadraticCurveTo(cx - half * 0.36, y0 - tall * 0.075, ...tip)
      ctx.fill()
    }
  }
}

function cabin(ctx, env, x) {
  const s = env.h * 0.062
  const y = footAt(env, x) + s * 0.06
  const far = 0.10
  const eave = y - s * 0.42
  const ridge = y - s * 0.86
  plume(ctx, env, x + s * 0.44, ridge - s * 0.16, s * 0.13, 0.5)
  // Chimney.
  ctx.fillStyle = env.tint([126, 116, 110], far)
  ctx.fillRect(x + s * 0.37, ridge - s * 0.14, s * 0.14, s * 0.4)
  // The long wall, then the gable end.
  ctx.fillStyle = env.tint([134, 88, 54], far)
  ctx.fillRect(x - s * 0.16, eave, s * 0.90, y - eave)
  ctx.fillStyle = env.tint([98, 62, 40], far)
  ctx.beginPath()
  ctx.moveTo(x - s * 0.62, y)
  ctx.lineTo(x - s * 0.62, eave)
  ctx.lineTo(x - s * 0.39, ridge)
  ctx.lineTo(x - s * 0.16, eave)
  ctx.lineTo(x - s * 0.16, y)
  ctx.fill()
  ctx.strokeStyle = env.tint([70, 44, 30], far, 0.5)
  ctx.lineWidth = Math.max(0.5, s * 0.012)
  ctx.beginPath()
  for (let k = 1; k < 5; k++) {
    ctx.moveTo(x - s * 0.62, y - s * 0.084 * k)
    ctx.lineTo(x + s * 0.74, y - s * 0.084 * k)
  }
  ctx.stroke()
  // Roof, white once it has snowed.
  const slate = [86, 66, 62]
  ctx.fillStyle = env.tint(slate.map((v, k) => lerp(v, [236, 243, 252][k], clamp(env.roof * 1.4))), far)
  ctx.beginPath()
  ctx.moveTo(x - s * 0.39, ridge - s * 0.03)
  ctx.lineTo(x + s * 0.60, ridge - s * 0.03)
  ctx.lineTo(x + s * 0.84, eave + s * 0.05)
  ctx.lineTo(x - s * 0.12, eave + s * 0.05)
  ctx.fill()
  ctx.strokeStyle = ctx.fillStyle
  ctx.lineWidth = s * 0.055
  ctx.beginPath()
  ctx.moveTo(x - s * 0.68, eave + s * 0.05)
  ctx.lineTo(x - s * 0.39, ridge)
  ctx.stroke()

  const on = env.lamps
  const pane = (px, py, pw, ph) => {
    ctx.fillStyle = env.tint([70, 88, 104], far)
    ctx.fillRect(px, py, pw, ph)
    ctx.fillStyle = `rgba(255,202,112,${on})`
    ctx.fillRect(px, py, pw, ph)
  }
  pane(x + s * 0.02, y - s * 0.31, s * 0.17, s * 0.15)
  pane(x + s * 0.42, y - s * 0.31, s * 0.17, s * 0.15)
  pane(x - s * 0.45, y - s * 0.40, s * 0.12, s * 0.15)
  glowAt(ctx, x + s * 0.2, y - s * 0.22, s * 0.95, [255, 186, 92], on * 0.42)
}

export function mountains({ wide }) {
  const set = PINES[wide ? 'wide' : 'tall']
  const tallest = Math.max(...set.map((p) => p[1]))
  const shapes = set.map((_, k) => {
    const rand = seeded(k * 77 + 5)
    return Array.from({ length: TIERS }, () => rand(0.86, 1.12))
  })
  return {
    step() {},
    draw(ctx, env) {
      cabin(ctx, env, CABIN[wide ? 'wide' : 'tall'] * env.w)
      set.forEach(([across, tall], k) => pine(ctx, env, across * env.w, tall * env.h, shapes[k], tall / tallest))
    },
  }
}
