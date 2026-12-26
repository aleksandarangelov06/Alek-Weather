// A small gabled house, worked out in space so it has a front, a side and a roof with depth.
import { lerp } from './shared'

/** Where a point of the house is in view; `eye` is how far down the horizon is. */
export function placer({ x, y, yaw, long, wide, dist }, eye) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
  return (a, b, up) => {
    const near = dist / (dist + a * long * s + b * wide * c)
    return [x + (a * long * c - b * wide * s) * near, eye + (y - eye - up) * near]
  }
}

/**
 * `x`, `y`: its nearest corner, on the ground, in view px. `yaw` turns it: 0 has the long wall
 * square to us. `long`, `wide`, `tall` and `rise` (of the roof) are in px, and so is `dist`, how far off
 * it is. `front` and `end` are how much light falls on the long wall and on the gable.
 * Returns the function that places a point: along the long wall, along the gable (0 to 1), and up.
 */
export function house(ctx, env, { x, y, yaw, long, wide, tall, rise, dist, far = 0, wall, roof, front, end, windows, gable, under }) {
  const at = placer({ x, y, yaw, long, wide, dist }, env.h * (1 - env.horizon))
  const fill = (points, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    points.forEach((p, k) => (k ? ctx.lineTo(...p) : ctx.moveTo(...p)))
    ctx.fill()
  }
  const tone = (rgb, shade, alpha) => env.tint(rgb.map((v) => v * shade), far, alpha)
  const onFront = (p, up) => at(p, 0, up)
  const onEnd = (p, up) => at(0, p, up)
  const panel = (on, p0, p1, low, high, color) => fill([on(p0, low), on(p1, low), on(p1, high), on(p0, high)], color)
  const ridge = tall + rise
  const over = 0.13 * wide
  const [oa, ob] = [over / long, over / wide]
  const eaves = tall - 2 * rise * ob
  const thick = tall * 0.085

  // On the ground its foundation goes down into the grass; on a platform it stops at the boards.
  const base = under ? 0 : -tall * 0.12

  // Walls, boarded, with the shadow of the roof across the top.
  panel(onFront, 0, 1, base, tall, tone(wall, front))
  fill([onEnd(0, base), onEnd(1, base), onEnd(1, tall), onEnd(0.5, ridge), onEnd(0, tall)], tone(wall, end))
  if (tall > 16) {
    for (let k = 1; k < 9; k++) {
      const up = tall * k / 9
      panel(onFront, 0, 1, up, up + tall * 0.012, tone(wall, front * 0.86))
      panel(onEnd, 0, 1, up, up + tall * 0.012, tone(wall, end * 0.86))
    }
  }
  panel(onFront, 0, 1, tall * 0.76, tall, tone(wall, front * 0.62))
  fill([onEnd(0, tall * 0.84), onEnd(0.5, ridge - tall * 0.16), onEnd(1, tall * 0.84), onEnd(1, tall), onEnd(0.5, ridge), onEnd(0, tall)], tone(wall, end * 0.66))
  panel(onFront, 0, 1, base, tall * 0.05, tone([120, 116, 110], front))
  panel(onEnd, 0, 1, base, tall * 0.05, tone([120, 116, 110], end))

  // Windows and doors, set back into the wall.
  const opening = (on, p, across, low, high, shade, door) => {
    const [l, r, m] = [p - across / 2, p + across / 2, across * 0.16]
    panel(on, l - m, r + m, low - tall * 0.03, high + tall * 0.04, tone([244, 242, 234], shade * 1.04))
    panel(on, l, r, low, high, tone(door ? [92, 58, 44] : [66, 84, 100], shade))
    if (!door) {
      panel(on, l, r, low, high, `rgba(255,206,120,${env.lamps})`)
      panel(on, p - across * 0.04, p + across * 0.04, low, high, tone([236, 234, 226], shade * 0.9))
      panel(on, l, r, (low + high) / 2 - tall * 0.01, (low + high) / 2 + tall * 0.01, tone([236, 234, 226], shade * 0.9))
    }
    panel(on, l, r, lerp(high, low, 0.14), high, 'rgba(10,14,20,0.38)')
    panel(on, l - m * 1.4, r + m * 1.4, low - tall * 0.06, low - tall * 0.02, tone([250, 248, 240], shade * 1.1))
  }
  for (const [p, across, low, high, door] of windows) opening(onFront, p, across, low * tall, high * tall, front, door)
  for (const [p, across, low, high, door] of gable) opening(onEnd, p, across, low * tall, high * tall, end, door)

  // The roof: the slope we see, its courses, and the boards along its edges.
  const snowy = env.roof > 0.25
  const cover = snowy ? [234, 240, 248] : roof
  const slope = (a0, a1, t0, t1, color) => {
    const p = (a, t) => at(a, lerp(-ob, 0.5, t), lerp(eaves, ridge, t))
    fill([p(a0, t0), p(a1, t0), p(a1, t1), p(a0, t1)], color)
  }
  slope(-oa, 1 + oa, 0, 1, tone(cover, 0.96))
  if (rise > 9) for (let k = 0; k < 8; k++) slope(-oa, 1 + oa, k / 8, k / 8 + 0.035, tone(cover, snowy ? 0.93 : 0.76))
  slope(-oa, 1 + oa, 0.955, 1, tone(cover, 1.14))
  const board = (color, from, to) => {
    fill([at(-oa, -ob, eaves - from), at(-oa, 0.5, ridge - from), at(-oa, 0.5, ridge - to), at(-oa, -ob, eaves - to)], color)
    fill([at(-oa, 1 + ob, eaves - from), at(-oa, 0.5, ridge - from), at(-oa, 0.5, ridge - to), at(-oa, 1 + ob, eaves - to)], color)
  }
  board(tone([240, 238, 230], end * 0.98), 0, thick)
  board(tone(cover, 0.70), -thick * 0.35, thick * 0.15)
  fill([at(-oa, -ob, eaves - thick), at(1 + oa, -ob, eaves - thick), at(1 + oa, -ob, eaves), at(-oa, -ob, eaves)], tone([244, 242, 234], front))
  // Seen from below, the platform's edge is in front of the foot of the walls.
  under?.(at, fill, tone)
  return at
}
