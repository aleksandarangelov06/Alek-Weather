// What the scenes share: the ground they stand on, and the light that falls on it. The
// shader (skyShader.js) draws the same hill, shore and air, so the two have to match.

export const lerp = (a, b, t) => a + (b - a) * t
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t))

/** Repeatable random numbers, so a scene comes out the same each time it's drawn. */
export function seeded(seed) {
  let s = seed
  return (a = 0, b = 1) => {
    s = (s * 1664525 + 1013904223) >>> 0
    return a + (s / 4294967296) * (b - a)
  }
}

// Heights are in view heights from the bottom; x is too, from the middle of the view.
export const hillAt = (x, horizon) => horizon + 0.034 * Math.sin(x * 1.5 + 0.5) + 0.010 * Math.sin(x * 4.1 + 1)

/** The waterline: a dune at `spot`, running down to the left. A cold coast has a headland. */
export function shoreAt(x, horizon, spot, warm) {
  const t = x - spot
  return horizon - 0.018 - 0.15 * (1 - Math.exp(-2.6 * Math.max(0, 0.06 - t))) + 0.005 * Math.sin(x * 5)
    + (1 - warm) * 0.040 * smooth(-0.13, 0.02, t)
}

/** How much the waves move that line, 0 to 1: washed() in the shader. */
export const washedAt = (x, spot, warm) => lerp(1 - smooth(-0.25, -0.15, x - spot), 1 - smooth(-0.05, 0.10, x - spot), warm)

// The air at the horizon, which anything far off fades into.
function airColor({ day, cloud, dark }) {
  const over = smooth(0.6, 1, cloud)
  const open = mix([0.13, 0.36, 0.60], [0.70, 0.92, 0.98], day)
  const grey = mix([0.24, 0.40, 0.56], [0.74, 0.84, 0.86], day)
  const dusk = 4 * day * (1 - day)
  const glow = mix([0.55, 0.22, 0.02], [0.16, 0.07, 0.02], over)
  return mix(open, grey, over).map((v, k) => 255 * (v * lerp(1, 0.82, dark) + dusk * glow[k]))
}

/** Whether a storm this bad takes the power out: gusts that bring down lines, a tornado, or a blizzard. */
export const powerOut = ({ gust, funnel, snow }) => gust >= 58 || funnel > 0.5 || (snow >= 0.85 && gust >= 45)

const FLICKER = [[0, 0.10], [0.28, 0.40], [0.52, 0.80], [0.92, 1.0]] // when they're off, in seconds
export const FLICKER_S = 1.3
/** The lights `age` seconds after the power fails (`out`) or comes back, 0 to 1. */
export function powerAt(out, age) {
  if (age >= FLICKER_S) return out ? 0 : 1
  const off = FLICKER.some(([from, to]) => age >= from && age < to)
  return out ? (off ? 0.12 : 0.85) : off ? 0.6 : 0
}

/** Everything a scene needs to draw itself this moment. */
export function lightOn(now, { w, h, horizon, time, sway }) {
  const over = smooth(0.6, 1, now.cloud)
  const glow = lerp(0.40, 1, now.day) * lerp(1, 0.72, now.dark) * lerp(1, 0.92, over)
  const night = (1 - now.day) * 0.8
  const cool = [lerp(1, 0.66, night), lerp(1, 0.84, night), lerp(1, 1.18, night)]
  const air = airColor(now)
  return {
    ...now, w, h, horizon, time, sway, air,
    // Lamps and windows: on from dusk, and in a storm dark enough to need them, while there's power.
    lamps: clamp(Math.max(1 - now.day * 1.6, (now.dark - 0.6) * 0.8)) * (now.power ?? 1),
    /** A color as it looks out there; `far` is how much of the air is in the way. */
    tint(rgb, far = 0, alpha = 1) {
      const haze = clamp(far + now.fog * lerp(0.35, 1, clamp(far * 2.5)))
      const [r, g, b] = rgb.map((v, k) => Math.min(255, lerp(v * glow * cool[k], air[k], haze)) | 0)
      return alpha === 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`
    },
    /** The hill's height on the screen, in px from the top, at `px` across. */
    hill: (px) => h * (1 - hillAt((px - w / 2) / h, horizon)),
  }
}

const PARTS = 4 // of a picture for later, drawn in one frame
const FADE_S = 0.5

/**
 * A picture that only changes with the light, kept between frames. `top` and `bottom` are
 * the band of the view it fills, from the top; `paint(ctx, env)` draws it in view px, and as a
 * generator it can stop between any two parts. `always`: it looks the same in any light.
 *
 * New light doesn't redraw it on the way there, which would be every frame. It's drawn once as
 * it will be (`env.to`), a little each frame, and then faded in over the old one.
 */
export function keptLayer(top, bottom, paint, always = false) {
  const makeSheet = () => {
    const canvas = document.createElement('canvas')
    return { canvas, ctx: canvas.getContext('2d'), key: '' }
  }
  let shown = makeSheet()
  let next = null
  let job = null   // what's left to draw of `next`
  let fade = 0
  let size = ''
  const keyOf = (env) => (always ? 'always' : [env.day, env.dark, env.cloud, env.fog, env.ground, env.roof, env.power ?? 1].map((v) => Math.round(v * 50)).join())
  const begin = (sheet, env, dpr) => {
    const { canvas, ctx } = sheet
    const [w, h] = [Math.round(env.w * dpr), Math.round((bottom - top) * env.h * dpr)]
    // Setting the size clears it, and lets go of anything left from a drawing cut short.
    canvas.width = w
    canvas.height = h
    ctx.setTransform(dpr, 0, 0, dpr, 0, -top * env.h * dpr)
    sheet.key = keyOf(env)
    return paint(ctx, env)
  }
  return (onto, env) => {
    const { w, h } = env
    const to = env.to ?? env
    const dpr = onto.getTransform().a
    const fits = [w, h, dpr].join()
    const put = ({ canvas }) => onto.drawImage(canvas, 0, top * h, w, canvas.height / dpr)
    if (size !== fits || (!env.dt && shown.key !== keyOf(to))) {
      size = fits
      job = null
      fade = 0
      const all = begin(shown, to, dpr)
      if (all) while (!all.next().done);
    } else if (job) {
      for (let k = 0; k < PARTS && job; k++) if (job.next().done) job = null
      // The browser puts off the work until a picture is used, which would be all of it at once.
      // Using a corner of it, out of view, has this frame's share done now.
      onto.drawImage(next.canvas, 0, 0, 1, 1, -9, -9, 1, 1)
      if (!job) fade = 0.001
    } else if (fade) {
      fade += env.dt / FADE_S
      if (fade >= 1) { [shown, next] = [next, shown]; fade = 0 }
    } else if (shown.key !== keyOf(to)) {
      next ??= makeSheet()
      job = begin(next, to, dpr) ?? null
      if (!job) fade = 0.001
    }
    put(shown)
    if (!fade) return
    const alpha = onto.globalAlpha
    onto.globalAlpha = alpha * fade
    put(next)
    onto.globalAlpha = alpha
  }
}

/** A soft round light. */
export function glowAt(ctx, x, y, r, [red, green, blue], alpha) {
  if (alpha < 0.02) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, `rgba(${red},${green},${blue},${alpha})`)
  g.addColorStop(0.25, `rgba(${red},${green},${blue},${alpha * 0.42})`)
  g.addColorStop(1, `rgba(${red},${green},${blue},0)`)
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

/** Smoke or steam from (x, y), rising in still air and lying flat in a gale. */
export function plume(ctx, env, x, y, size, alpha, seed = 0) {
  const push = clamp(env.gust / 45)
  for (let k = 0; k < 9; k++) {
    const age = (env.time * lerp(0.13, 0.30, push) + k / 9 + seed) % 1
    const r = size * (0.25 + age * 1.5)
    const px = x + size * age * (0.6 + push * 11) + Math.sin(age * 9 + k) * size * 0.25
    const py = y - size * age * lerp(6.5, 1.8, push)
    ctx.fillStyle = env.tint([236, 240, 244], 0.12, alpha * (1 - age) * Math.min(1, age * 6))
    ctx.beginPath()
    ctx.arc(px, py, r, 0, 6.29)
    ctx.fill()
  }
}
