// Open country: turbines on a hill, turning with the wind.
import { glowAt, lerp } from './shared'

// [across, hub height, blade length, starting angle], in widths and view heights, far to near.
// The wide ones run the width of the view, the big one clear of the words at the left and of
// a tornado, which hangs in the middle.
const TURBINES = {
  tall: [[0.10, 0.048, 0.029, 1.4], [0.57, 0.056, 0.034, 0.3], [0.31, 0.098, 0.060, 0.8], [0.83, 0.205, 0.122, 0.45]],
  wide: [[0.20, 0.055, 0.033, 0.9], [0.93, 0.064, 0.038, 1.7], [0.395, 0.074, 0.044, 0.6], [0.03, 0.090, 0.054, 0.2], [0.635, 0.125, 0.075, 1.2], [0.80, 0.265, 0.158, 0.45]],
}

// The red aircraft lamp, standing on the back of the housing at (x, y): a glass dome on a
// short foot, blinking once it's dark enough to need it. Drawn before the blades, which
// pass in front of it.
function lamp(ctx, env, x, y, len, housing, tone) {
  const on = env.lamps * Math.max(0, Math.sin(env.time * 2.6)) ** 2
  const r = Math.max(0.7, len * 0.018)
  const top = y - r * 2.6
  // Its light on the housing under it.
  if (on > 0.02) {
    ctx.save()
    ctx.clip(housing)
    glowAt(ctx, x, y, len * 0.10, [255, 70, 54], on * 0.9)
    ctx.restore()
  }
  ctx.fillStyle = tone(112, 2)
  ctx.fillRect(x - r * 0.75, y - r * 0.9, r * 1.5, r * 1.3)
  // The dome: lighter toward the light, darker round the far side.
  const lit = (from, to) => from.map((v, k) => lerp(v, to[k], Math.min(1, on * 1.6)) | 0).join()
  const glass = ctx.createRadialGradient(x - r * 0.35, top + r * 0.5, 0, x, top + r * 0.9, r * 1.7)
  glass.addColorStop(0, `rgb(${lit([196, 92, 84], [255, 226, 210])})`)
  glass.addColorStop(0.45, `rgb(${lit([142, 38, 34], [255, 92, 72])})`)
  glass.addColorStop(1, `rgb(${lit([74, 18, 20], [196, 30, 28])})`)
  ctx.fillStyle = glass
  ctx.beginPath()
  ctx.moveTo(x - r, y - r * 0.8)
  ctx.lineTo(x - r, top + r)
  ctx.arc(x, top + r, r, Math.PI, 0)
  ctx.lineTo(x + r, y - r * 0.8)
  ctx.fill()
  glowAt(ctx, x, top + r, Math.max(4, len * 0.13), [255, 80, 64], on * 0.8)
}

function turbine(ctx, env, [across, hub, blade], angle, near) {
  const { w, h, day, dark, fog } = env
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

  // The housing behind the hub, running back to the right as we see it from the side a
  // little. Round: lit along the top, in shade under it.
  const shell = ctx.createLinearGradient(0, y - len * 0.042, 0, y + len * 0.042)
  shell.addColorStop(0, tone(238, 0.5))
  shell.addColorStop(0.45, tone(196, 1.5))
  shell.addColorStop(1, tone(128, 2.5))
  const housing = new Path2D()
  housing.ellipse(x + len * 0.048, y, len * 0.098, len * 0.042, 0, 0, 6.29)
  ctx.fillStyle = shell
  ctx.fill(housing)
  lamp(ctx, env, x + len * 0.088, y - len * 0.036, len, housing, tone)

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
