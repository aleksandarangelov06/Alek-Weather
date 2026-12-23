// Open country: turbines on a hill, turning with the wind.
import { glowAt, lerp } from './shared'

// [across, hub height, blade length, starting angle], in widths and view heights, far to near.
const TURBINES = {
  tall: [[0.10, 0.048, 0.029, 1.4], [0.57, 0.056, 0.034, 0.3], [0.31, 0.098, 0.060, 0.8], [0.83, 0.205, 0.122, 0.45]],
  wide: [[0.345, 0.070, 0.042, 0.9], [0.62, 0.060, 0.036, 1.7], [0.03, 0.090, 0.054, 0.2], [0.42, 0.120, 0.072, 1.2], [0.535, 0.265, 0.158, 0.45]],
}

function turbine(ctx, env, [across, hub, blade], angle, near) {
  const { w, h, day, dark, fog, time } = env
  const x = across * w
  const y = lerp(env.hill(x), env.snowTop(x), 0.65) - hub * h // up with the snow, so the blades clear it
  const len = blade * h
  const lit = lerp(0.66, 1, day) * lerp(1, 0.8, dark)
  const haze = fog * lerp(0.75, 0.25, near)
  const night = (1 - day) * 2.6
  const tone = (v, cool = 0) => {
    const blue = cool + night
    const c = lerp(v * lit, lerp(84, 205, day), haze)
    return `rgb(${c - blue * 9 | 0},${c - blue * 3 | 0},${Math.min(255, c + blue * 5) | 0})`
  }
  const foot = Math.max(1.1, len * 0.062)
  const neck = Math.max(0.7, len * 0.03)

  // The tower, round: bright on the side toward the light. Its foot is cut to the slope, a
  // little up it, so it stands behind the grass on the ridge. Snow buries that grass, so
  // then it goes on down into the snow.
  const cut = h * lerp(-0.003, 0.004, Math.min(1, env.ground))
  const g = ctx.createLinearGradient(x - foot, 0, x + foot, 0)
  g.addColorStop(0, tone(150, 2))
  g.addColorStop(0.65, tone(255))
  g.addColorStop(1, tone(205, 1))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(x - neck, y)
  ctx.lineTo(x + neck, y)
  ctx.lineTo(x + foot, env.hill(x + foot) + cut)
  ctx.lineTo(x - foot, env.hill(x - foot) + cut)
  ctx.fill()

  // The housing behind the hub.
  ctx.fillStyle = tone(190, 1.5)
  ctx.beginPath()
  ctx.ellipse(x + len * 0.035, y, len * 0.085, len * 0.04, 0, 0, 6.29)
  ctx.fill()

  const bladeFill = ctx.createLinearGradient(-len * 0.05, 0, len * 0.06, 0)
  bladeFill.addColorStop(0, tone(255))
  bladeFill.addColorStop(0.55, tone(240, 0.5))
  bladeFill.addColorStop(1, tone(168, 2))
  for (let k = 0; k < 3; k++) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(0.94, 1) // turned a little away from us
    ctx.rotate(angle + (k * Math.PI * 2) / 3)
    ctx.fillStyle = bladeFill
    ctx.beginPath()
    ctx.moveTo(-len * 0.018, 0)
    ctx.bezierCurveTo(-len * 0.022, -len * 0.10, -len * 0.034, -len * 0.16, -len * 0.026, -len * 0.26)
    ctx.quadraticCurveTo(-len * 0.018, -len * 0.7, len * 0.012, -len)
    ctx.quadraticCurveTo(len * 0.034, -len * 0.62, len * 0.052, -len * 0.24)
    ctx.bezierCurveTo(len * 0.058, -len * 0.13, len * 0.026, -len * 0.08, len * 0.018, 0)
    ctx.fill()
    ctx.restore()
  }

  const cap = ctx.createRadialGradient(x - len * 0.02, y - len * 0.02, 0, x, y, len * 0.055)
  cap.addColorStop(0, tone(255))
  cap.addColorStop(1, tone(172, 1.5))
  ctx.fillStyle = cap
  ctx.beginPath()
  ctx.arc(x, y, Math.max(1, len * 0.05), 0, 6.29)
  ctx.fill()

  // A red lamp on the hub, once it's dark enough to need it.
  glowAt(ctx, x, y, Math.max(4, len * 0.15), [255, 80, 64], env.lamps * Math.max(0, Math.sin(time * 2.6)) ** 2)
}

export function windFarm({ wide }) {
  const set = TURBINES[wide ? 'wide' : 'tall']
  const angles = set.map((t) => t[3])
  return {
    step(dt, now) {
      // Turning from a light breeze, and flat out in a storm. Real ones brake at about 55 mph,
      // but one standing still would say there's no wind.
      const turn = now.wind < 2 ? 0.08 : Math.min(5.5, 0.3 + now.wind * 0.1)
      set.forEach(([, , blade], k) => { angles[k] += dt * turn * lerp(1.35, 0.85, blade / 0.18) })
    },
    draw(ctx, env) {
      set.forEach((t, k) => turbine(ctx, env, t, angles[k], k / (set.length - 1)))
    },
  }
}
