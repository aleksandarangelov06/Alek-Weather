import { echoOf } from './radarColors'

export const MASK_PX = 6
const AREA_PER_DROP = 420
const MAX_DROPS = 4200

const ECHO_MIN_ALPHA = 24 // tile pixels fainter than this are blank map

const strengthOf = (dbz) => Math.max(0.02, Math.min(0.95, (dbz - 8) / 50))

const density = (I) => 0.05 + 0.95 * Math.pow(I, 1.2)

// The conditions grid's shape (see fetchPhaseField in RadarRain).
export const PHASE_COLS = 4
export const PHASE_ROWS = 3

function blendAt(field, grid, lat, lng) {
  const fx = Math.max(0, Math.min(PHASE_COLS - 1, ((lng - field.w) / (field.e - field.w)) * (PHASE_COLS - 1)))
  const fy = Math.max(0, Math.min(PHASE_ROWS - 1, ((lat - field.s) / (field.n - field.s)) * (PHASE_ROWS - 1)))
  const x0 = Math.min(PHASE_COLS - 2, fx | 0), y0 = Math.min(PHASE_ROWS - 2, fy | 0)
  const tx = fx - x0, ty = fy - y0
  let sum = 0, wsum = 0
  for (const [dx, dy, wgt] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
    const v = grid[(y0 + dy) * PHASE_COLS + x0 + dx]
    if (Number.isNaN(v)) continue
    sum += v * wgt; wsum += wgt
  }
  return wsum > 0 ? sum / wsum : NaN
}
const scoreAt = (field, lat, lng) => blendAt(field, field.val, lat, lng)
const tempAt = (field, lat, lng) => (field.temp ? blendAt(field, field.temp, lat, lng) : NaN)

const POWDER_F = 15
const WET_F = 32
function snowWetness(tempF) {
  if (!Number.isFinite(tempF)) return 0.5
  return Math.max(0, Math.min(1, (tempF - POWDER_F) / (WET_F - POWDER_F)))
}

// `typed`: the radar's own colors tell snow from rain. Without, the conditions there do.
export function classifyMask(px, mw, mh, place, fb, typed = false) {
  const mask = new Float32Array(mw * mh)
  const kind = new Uint8Array(mw * mh) // 1 = snow
  let echo = false
  for (let i = 0, j = 0; i < mask.length; i++, j += 4) {
    if (px[j + 3] < ECHO_MIN_ALPHA) continue
    const { dbz, snow } = echoOf(px[j], px[j + 1], px[j + 2])
    mask[i] = strengthOf(dbz)
    if (typed && snow) kind[i] = 1
    echo = true
  }
  const wet = new Float32Array(mw * mh).fill(0.5) // snow only: see snowWetness
  if (place?.field) {
    const { field, lats, lngs } = place
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const i = y * mw + x
        if (mask[i] <= 0) continue // no echo, nothing to decide
        if (!typed) {
          const sc = scoreAt(field, lats[y], lngs[x])
          kind[i] = Number.isNaN(sc) ? (fb ? 1 : 0) : sc <= 0 ? 1 : 0
        }
        if (kind[i]) wet[i] = snowWetness(tempAt(field, lats[y], lngs[x]))
      }
    }
  } else if (fb && !typed) {
    kind.fill(1)
  }
  return { mask, kind, wet, echo }
}

const MAX_STEP_S = 0.05
const MARGIN = 30 // px past the map's edges that drops come down in too

const RAIN_RGB = '222, 236, 255'
const RIPPLE_S = 0.5
const RIPPLE_FROM = 0.35 // only the nearer drops leave one
const RIPPLE_FLAT = 0.5 // seen at a slant, not from straight above

// How far into its hard form a drop is, 0 to 1, by the echo it falls in. On the map's colors,
// rain starts at the darkest green and is there by orange, and snow is there by the deepest blue.
const hardRain = (I) => smooth((I - 0.42) / 0.2)
const hardSnow = (I) => smooth((I - 0.3) / 0.24)
const RIPPLE_MIN = 0.2 // drizzle weaker than this lands without a mark
const BEAD_LEVELS = 5 // beads are drawn together, by how clear they are

// Half the width of each picture, for a flake of radius 1.
const DOT_SIZE = 1.5
const STAR_SIZE = 1.75

const rand = (a, b) => a + Math.random() * (b - a)
const wrap = (v, from, to) => from + ((((v - from) % (to - from)) + (to - from)) % (to - from))
const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c) }

// A slow breeze, -1 to 1, that passes over the map: neighboring flakes lean together.
const breeze = (t, x, y) =>
  0.65 * Math.sin(t * 0.45 - x * 0.006 + y * 0.002) + 0.35 * Math.sin(t * 1.05 - x * 0.011 - y * 0.005)

function picture(w, h, draw) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
  draw(c.getContext('2d'))
  return c
}

// Each kind of drop is drawn once, and copied from then on.
function makeArt() {
  return {
    // A flake further off: soft at the rim, with no ring around it.
    dot: picture(32, 32, (g) => {
      const fill = g.createRadialGradient(16, 16, 0, 16, 16, 16)
      fill.addColorStop(0, 'rgba(255, 255, 255, 1)')
      fill.addColorStop(0.4, 'rgba(255, 255, 255, 0.95)')
      fill.addColorStop(0.7, 'rgba(255, 255, 255, 0.4)')
      fill.addColorStop(1, 'rgba(255, 255, 255, 0)')
      g.fillStyle = fill
      g.fillRect(0, 0, 32, 32)
    }),
    // One up close: six rounded arms.
    star: picture(64, 64, (g) => {
      g.translate(32, 32)
      g.strokeStyle = '#fff'
      g.lineCap = 'round'
      g.lineWidth = 6
      g.beginPath()
      for (let i = 0; i < 6; i++) {
        g.rotate(Math.PI / 3)
        g.moveTo(0, 0)
        g.lineTo(0, -27)
        g.moveTo(-8, -23)
        g.lineTo(0, -15)
        g.lineTo(8, -23)
      }
      g.stroke()
    }),
    // A drop with its trail: thin and clear at the top, round and bright at the bottom.
    streak: picture(16, 128, (g) => {
      const fill = g.createLinearGradient(0, 0, 0, 128)
      fill.addColorStop(0, `rgba(${RAIN_RGB}, 0)`)
      fill.addColorStop(0.55, `rgba(${RAIN_RGB}, 0.3)`)
      fill.addColorStop(1, `rgba(${RAIN_RGB}, 1)`)
      g.fillStyle = fill
      g.beginPath()
      g.moveTo(7, 0)
      g.lineTo(1, 118)
      g.quadraticCurveTo(1, 128, 8, 128)
      g.quadraticCurveTo(15, 128, 15, 118)
      g.lineTo(9, 0)
      g.fill()
    }),
    ring: picture(48, 48, (g) => {
      g.strokeStyle = `rgb(${RAIN_RGB})`
      g.lineWidth = 6
      g.beginPath()
      g.arc(24, 24, 20, 0, Math.PI * 2)
      g.stroke()
    }),
  }
}

const EDGE_SLACK = 3 // px the mask can be out by, being coarser than the colors on the map
const EDGE_FADE = 5 // px over which a flake fades, before that

/** How far each cell of snow is from the nearest without, in px. 0 for those without. */
export function snowEdge({ mask, kind, mw, mh }) {
  const out = new Float32Array(mw * mh)
  for (let i = 0; i < out.length; i++) out[i] = kind[i] === 1 && mask[i] > 0 ? 1e4 : 0
  const near = (i, x, y, dx, dy, d) => {
    const nx = x + dx, ny = y + dy
    if (nx >= 0 && ny >= 0 && nx < mw && ny < mh) out[i] = Math.min(out[i], out[ny * mw + nx] + d)
  }
  // Down the map and back up, each cell going by the neighbors already done.
  for (const s of [1, -1]) {
    for (let k = 0; k < out.length; k++) {
      const i = s > 0 ? k : out.length - 1 - k
      if (!out[i]) continue
      const x = i % mw, y = (i / mw) | 0
      near(i, x, y, -s, 0, 1)
      near(i, x, y, 0, -s, 1)
      near(i, x, y, -s, -s, Math.SQRT2)
      near(i, x, y, s, -s, Math.SQRT2)
    }
  }
  // From the middle of a cell: the edge is half a cell nearer than the next one's middle.
  for (let i = 0; i < out.length; i++) if (out[i]) out[i] = (out[i] - 0.5) * MASK_PX
  return out
}

export function createRain(ctx) {
  let W = 0, H = 0
  let drops = []
  let mask = null, kind = null, wet = null, edge = null, mw = 0, mh = 0
  let maskOrigin = null
  let lastOrigin = null
  let lastZoom = null
  let lastFrame = 0
  let clock = 0 // seconds of falling so far
  let fb = false
  let art = null

  // Where a drop comes down. Each keeps to its own part of the map, so slow snow and fast rain
  // stay as evenly spread as they started.
  const settle = (d) => {
    d.hx = wrap(d.hx + rand(-40, 40), -MARGIN, W + MARGIN)
    d.hy = wrap(d.hy + rand(-40, 40), -MARGIN, H + MARGIN)
    d.gone = 0
    d.vis = 0
  }
  const make = () => {
    const z = Math.pow(Math.random(), 1.4) // most sit back, a few up close
    return {
      z,
      hx: rand(-MARGIN, W + MARGIN), hy: rand(-MARGIN, H + MARGIN),
      gone: Math.random(), // how much of its fall is behind it, 0 to 1
      vis: 0, // eases toward 1 over its own kind of echo and 0 off it
      gate: Math.random(),
      snow: false,
      rainFall: 110 + 130 * z + rand(-25, 25), rainSpeed: 430 + 420 * z + rand(-40, 40),
      len: 13 + 20 * z + rand(-2, 2),
      snowFall: 90 + 90 * z + rand(-20, 20), snowSpeed: 17 + 27 * z + rand(-4, 4),
      r: 1.1 + 2 * z + rand(0, 0.5),
      star: z > 0.5 && Math.random() < 0.6,
      phase: rand(0, Math.PI * 2), beat: rand(0.9, 1.7), swing: rand(4, 9),
      turn: rand(0, Math.PI), spin: rand(-0.35, 0.35),
      ring: 1, rx: 0, ry: 0, // the ripple it left, done at 1
      // The beads it throws up as it lands: which way, and how high.
      beads: Array.from({ length: 2 + Math.round(Math.random()) }, () => [rand(-1, 1), rand(0.5, 1.3)]),
    }
  }

  const cellAt = (x, y) => {
    const cx = Math.floor(x / MASK_PX), cy = Math.floor(y / MASK_PX)
    return cx >= 0 && cy >= 0 && cx < mw && cy < mh ? cy * mw + cx : -1
  }
  const snowAt = (x, y) => {
    const i = cellAt(x, y)
    return i >= 0 && mask[i] > 0 && kind[i] === 1
  }
  const rainAt = (x, y) => {
    const i = cellAt(x, y)
    return i >= 0 && mask[i] > 0 && kind[i] === 0
  }

  // How much of a flake shows where it is: none by the time its rim reaches the edge of the snow.
  // It goes by place, not time, as a flake still fading would drift out over the rain.
  const snowRoom = (x, y, r) => {
    const fx = Math.max(0, Math.min(mw - 1, x / MASK_PX - 0.5)), fy = Math.max(0, Math.min(mh - 1, y / MASK_PX - 0.5))
    const x0 = fx | 0, y0 = fy | 0
    const x1 = Math.min(mw - 1, x0 + 1), y1 = Math.min(mh - 1, y0 + 1)
    const tx = fx - x0, ty = fy - y0
    const top = edge[y0 * mw + x0] * (1 - tx) + edge[y0 * mw + x1] * tx
    const low = edge[y1 * mw + x0] * (1 - tx) + edge[y1 * mw + x1] * tx
    return Math.max(0, Math.min(1, (top * (1 - ty) + low * ty - r - EDGE_SLACK) / EDGE_FADE))
  }

  const drawFlake = (d, I, w, dt, offX, offY) => {
    // Wet snow falls faster and straighter, in bigger clumps; powder is fine and drifts.
    // Hard snow is driven: quick, big flakes, all slanting the way the wind blows.
    const hard = hardSnow(I)
    d.gone += (d.snowSpeed * (0.85 + 0.3 * I) * (0.8 + 0.5 * w) * (1 + 1.3 * hard) * dt) / d.snowFall
    if (d.gone >= 1) { settle(d); return }
    if (d.gate > density(I)) return
    const loose = (1.2 - 0.6 * w) * (1 - 0.45 * hard)
    const beat = d.phase + clock * d.beat
    const x = d.hx + Math.sin(beat) * d.swing * loose + breeze(clock, d.hx, d.hy) * (6 + 12 * d.z) * loose +
      d.snowFall * (d.gone - 0.5) * 0.85 * hard
    // It dips through the middle of each swing and floats at the ends of it.
    const y = d.hy - d.snowFall * (0.5 - d.gone) + Math.cos(beat * 2) * 1.4 * loose
    // Comes in softly, and shrinks a little into the map as it lands.
    const landing = smooth((1 - d.gone) / 0.22)
    const r = d.r * (0.8 + 0.4 * I) * (0.85 + 0.3 * w) * (0.7 + 0.3 * landing) * (0.9 + 0.35 * hard)
    const size = d.star ? r * STAR_SIZE : r * DOT_SIZE
    const a = snowRoom(x + offX, y + offY, size) * smooth(d.gone / 0.18) * landing * (0.42 + 0.5 * d.z) * (0.85 + 0.3 * I)
    if (a < 0.02) return
    ctx.globalAlpha = Math.min(1, a)
    if (!d.star) {
      ctx.drawImage(art.dot, x - size, y - size, size * 2, size * 2)
      return
    }
    const t = d.turn + clock * d.spin + Math.sin(beat) * 0.25
    const c = Math.cos(t) * scale, s = Math.sin(t) * scale
    ctx.setTransform(c, s, -s, c, x * scale, y * scale)
    ctx.drawImage(art.star, -size, -size, size * 2, size * 2)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
  }

  const drawDrop = (d, I, dt, offX, offY) => {
    const hard = hardRain(I)
    d.gone += (d.rainSpeed * (0.7 + 0.5 * I + 0.35 * hard) * dt) / d.rainFall
    const shown = d.gate <= density(I)
    if (d.gone >= 1) {
      if (shown && d.vis > 0.4 && I > RIPPLE_MIN && d.z > RIPPLE_FROM * (1 - 0.6 * hard)) {
        d.ring = 0; d.rx = d.hx; d.ry = d.hy; d.rI = I
      }
      settle(d)
      return
    }
    const y = d.hy - d.rainFall * (1 - d.gone)
    const len = d.len * (0.5 + 0.8 * I + 0.5 * hard) // short in drizzle, long in a downpour
    // Not over snow at all, even fading.
    if (snowAt(d.hx + offX, y + offY) || snowAt(d.hx + offX, y - len + offY)) { d.vis = 0; return }
    const over = shown && rainAt(d.hx + offX, y + offY) && rainAt(d.hx + offX, y - len + offY)
    d.vis += ((over ? 1 : 0) - d.vis) * (1 - Math.exp(-dt * 22))
    const a = d.vis * (0.3 + 0.55 * d.z) * (0.7 + 0.5 * I)
    if (a < 0.02) return
    const width = 0.9 + 1.1 * d.z + 0.5 * I + 0.7 * hard
    ctx.globalAlpha = Math.min(1, a)
    ctx.drawImage(art.streak, d.hx - width / 2, y - len, width, len)
  }

  const drawRipple = (d, dt) => {
    d.ring += dt / RIPPLE_S
    if (d.ring >= 1) return
    const r = (1.5 + (4 + 4 * d.z) * (1 - (1 - d.ring) ** 2)) * (0.85 + 0.5 * d.rI)
    ctx.globalAlpha = 0.5 * (1 - d.ring) ** 1.5 * (0.5 + 0.5 * d.z)
    ctx.drawImage(art.ring, d.rx - r, d.ry - r * RIPPLE_FLAT, r * 2, r * 2 * RIPPLE_FLAT)
    // Hard rain bounces: beads thrown up out of the ring, back down before it is gone.
    const hard = hardRain(d.rI)
    const t = d.ring / 0.7
    if (hard < 0.1 || t >= 1) return
    const size = (0.6 + 0.5 * d.z) * (1 - 0.4 * t)
    const up = 4 * t * (1 - t) * (5 + 6 * d.z) * hard
    const level = Math.min(BEAD_LEVELS - 1, (hard * (1 - t * t) * (0.55 + 0.4 * d.z) * BEAD_LEVELS) | 0)
    for (const [way, high] of d.beads) {
      thrown[level].push(d.rx + way * (2 + 7 * t) * (0.7 + 0.5 * d.z), d.ry - up * high, size)
    }
  }

  const thrown = Array.from({ length: BEAD_LEVELS }, () => [])
  const drawBeads = () => {
    ctx.fillStyle = `rgb(${RAIN_RGB})`
    thrown.forEach((list, level) => {
      if (!list.length) return
      ctx.globalAlpha = (level + 0.5) / BEAD_LEVELS
      ctx.beginPath()
      for (let k = 0; k < list.length; k += 3) {
        ctx.moveTo(list[k] + list[k + 2], list[k + 1])
        ctx.arc(list[k], list[k + 1], list[k + 2], 0, Math.PI * 2)
      }
      ctx.fill()
      list.length = 0
    })
  }

  let scale = 1
  return {
    resize(w, h, dpr) {
      W = Math.max(1, w)
      H = Math.max(1, h)
      scale = dpr
      ctx.canvas.width = Math.round(W * dpr)
      ctx.canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const n = Math.min(MAX_DROPS, Math.round((W * H) / AREA_PER_DROP))
      // Spread over the new size: left where they were, a map grown larger would have bare parts.
      drops = Array.from({ length: n }, make)
    },
    setFallback(v) { fb = !!v },
    // A fresh mask (see classifyMask), and the pan offset it was taken at.
    setMask(m, origin) {
      mask = m.mask; kind = m.kind; wet = m.wet; mw = m.mw; mh = m.mh
      edge = snowEdge(m)
      maskOrigin = origin
    },
    clearMask() { mask = null },
    // After a pause: no catch-up step for the time it was stopped.
    // The map may be anywhere by now: the drops stay put, and wait for a mask made there.
    reset() { lastFrame = 0; lastOrigin = null; lastZoom = null; maskOrigin = null },
    frame(now, o, zoom) {
      const dt = lastFrame ? Math.max(0, Math.min(MAX_STEP_S, (now - lastFrame) / 1000)) : 1 / 60
      lastFrame = now
      clock += dt
      ctx.globalAlpha = 1
      ctx.clearRect(0, 0, W, H)

      if (lastOrigin && zoom === lastZoom) {
        const dx = lastOrigin.x - o.x, dy = lastOrigin.y - o.y
        if (dx || dy) {
          for (const d of drops) {
            d.hx = wrap(d.hx + dx, -MARGIN, W + MARGIN)
            d.hy = wrap(d.hy + dy, -MARGIN, H + MARGIN)
            d.rx += dx; d.ry += dy
          }
        }
      }
      if (lastZoom !== null && zoom !== lastZoom) maskOrigin = null
      lastOrigin = o
      lastZoom = zoom
      if (!mask || !maskOrigin) return
      art ??= makeArt()

      const offX = o.x - maskOrigin.x, offY = o.y - maskOrigin.y
      for (const d of drops) {
        // What it is goes by where it lands.
        const i = cellAt(d.hx + offX, d.hy + offY)
        const I = i >= 0 ? mask[i] : 0
        const snow = i >= 0 ? kind[i] === 1 : fb
        if (snow !== d.snow) { d.snow = snow; d.vis = 0; d.gone = Math.random() }
        if (I <= 0) continue
        if (snow) drawFlake(d, I, wet[i], dt, offX, offY)
        else drawDrop(d, I, dt, offX, offY)
      }
      // On their own, as going back and forth between pictures for every drop is slow.
      for (const d of drops) {
        if (d.ring >= 1) continue
        if (rainAt(d.rx + offX, d.ry + offY)) drawRipple(d, dt)
        else d.ring = 1
      }
      drawBeads()
      ctx.globalAlpha = 1
    },
  }
}
