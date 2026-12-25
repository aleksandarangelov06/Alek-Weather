import { memo, useEffect, useRef } from 'react'
import { LOW_END } from '../utils/device'
import { sceneFor } from '../utils/weatherScene'
import { precipTier } from '../utils/weatherCodes'
import { newTilt, recentre, stepTilt } from '../utils/tilt'

const REF_FRAME_MS = 1000 / 74
// Capped so the first frame after a pause doesn't teleport every particle.
const MAX_STEP = 3
const TARGET_FPS = LOW_END ? 30 : 60

const isRainScene = (scene) => scene === 'rain' || scene === 'downpour' || scene === 'storm'
const isCloudScene = (scene) => scene === 'overcast' || scene === 'partly'

const CFG = {
  // Three depths, as a camera sees rain: far drops a fine haze, the middle ones clear streaks,
  // and a few close to the lens, wide, fast and out of focus. A streak is about as long as the
  // drop falls in two frames. `share` thins light rain out and
  // `wide` makes its drops finer.
  rain:     { color: [196, 212, 234], share: [0.75, 1], wide: [0.72, 1], layers: [
    { count: 110, alpha: 0.25, speed: [8, 12],  len: [14, 30],  width: 1.8 },
    { count: 40,  alpha: 0.43, speed: [14, 21], len: [34, 66],  width: 3.4 },
    { count: 9,   alpha: 0.21, speed: [26, 34], len: [90, 150], width: 9 },
  ] },
  downpour: { color: [196, 212, 234], layers: [
    { count: 170, alpha: 0.3, speed: [12, 16], len: [22, 34],   width: 1.8 },
    { count: 72,  alpha: 0.47, speed: [21, 27], len: [50, 76],   width: 4.2 },
    { count: 14,  alpha: 0.21, speed: [34, 42], len: [120, 180], width: 9 },
  ] },
  storm:    { color: [190, 204, 234], layers: [
    { count: 165, alpha: 0.3, speed: [12, 17], len: [22, 36],   width: 1.8 },
    { count: 70,  alpha: 0.47, speed: [22, 28], len: [52, 80],   width: 4.2 },
    { count: 14,  alpha: 0.21, speed: [35, 44], len: [120, 190], width: 9 },
  ] },
  // The low cloud the rain falls from, along the top of the sky.
  rainClouds: { count: LOW_END ? 3 : 5, alpha: [0.04, 0.08], speed: [0.05, 0.14], width: [460, 760], y: [-0.2, 0.08] },
  // Soft and faint, as if out of focus: the forecast is read over it. `counts` and
  // `sizes` are for light, moderate and heavy snow.
  snow:  { counts: [24, 40, 64], sizes: [[2.4, 5], [3.5, 8], [5, 11]], color: [180, 210, 240], alpha: 0.45, speed: [0.5, 1.6] },
  fog: {
    color: [232, 236, 240],
    layers: [
      { count: 4, y: [0.18, 0.55], height: [70, 120],  alpha: [0.10, 0.16], speed: [0.05, 0.11] },
      { count: 4, y: [0.42, 0.82], height: [110, 170], alpha: [0.14, 0.22], speed: [0.09, 0.18] },
      { count: 3, y: [0.68, 1.02], height: [150, 240], alpha: [0.18, 0.28], speed: [0.16, 0.30] },
    ],
    width: [1.0, 1.9],
    maxWidth: 1600,
    breathe: [14000, 26000],
  },
  overcast: { count: 7, alpha: [0.10, 0.20], speed: [0.12, 0.32], width: [320, 620] },
  partly:   { count: 4, alpha: [0.10, 0.18], speed: [0.10, 0.26], width: [260, 480] },
}

// One blurred flake, drawn at every size. Blurred once here rather than each frame.
const FLAKE_PX = 32
function makeFlakeSprite([r, g, b]) {
  const c = document.createElement('canvas')
  c.width = c.height = FLAKE_PX
  const ctx = c.getContext('2d')
  const mid = FLAKE_PX / 2
  const grad = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid)
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`)
  grad.addColorStop(0.3, `rgba(${r},${g},${b},0.75)`)
  grad.addColorStop(0.65, `rgba(${r},${g},${b},0.25)`)
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, FLAKE_PX, FLAKE_PX)
  return c
}

// One streak of rain, drawn at every size: soft across, faint at the tail and brightest just
// above its rounded lower end, as a falling drop blurs in a photo.
const STREAK_W = 16, STREAK_H = 128
function makeStreakSprite([r, g, b]) {
  const c = document.createElement('canvas')
  c.width = STREAK_W
  c.height = STREAK_H
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(STREAK_W, STREAK_H)
  for (let y = 0; y < STREAK_H; y++) {
    const t = (y + 0.5) / STREAK_H
    const along = t < 0.86 ? Math.pow(t / 0.86, 1.7) : Math.cos((t - 0.86) / 0.14 * Math.PI / 2)
    for (let x = 0; x < STREAK_W; x++) {
      const off = ((x + 0.5) / STREAK_W - 0.5) * 2
      const i = (y * STREAK_W + x) * 4
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b
      img.data[i + 3] = Math.round(255 * along * Math.exp(-off * off * 4.5) * (1 - off * off))
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function makeCloudSprite(width, rand, alpha) {
  const n = Math.round(rand(5, 8))
  const puffs = []
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1)
    // Taller in the middle, lower at the ends, with a little irregularity.
    const hump = Math.sin(t * Math.PI)
    puffs.push({
      r: width * (0.13 + 0.12 * hump) * rand(0.85, 1.15),
      x: width * (0.14 + 0.72 * t) + rand(-0.03, 0.03) * width,
      y: -hump * width * 0.08 + rand(-0.02, 0.02) * width,
    })
  }
  const pad = 2
  const minX = Math.min(...puffs.map(p => p.x - p.r)) - pad
  const maxX = Math.max(...puffs.map(p => p.x + p.r)) + pad
  const minY = Math.min(...puffs.map(p => p.y - p.r)) - pad
  const maxY = Math.max(...puffs.map(p => p.y + p.r)) + pad

  const c = document.createElement('canvas')
  c.width = Math.ceil(maxX - minX)
  c.height = Math.ceil(maxY - minY)
  const g = c.getContext('2d')
  for (const { x, y, r } of puffs) {
    const cx = x - minX, cy = y - minY
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r)
    grad.addColorStop(0, 'rgba(255,255,255,0.85)')
    grad.addColorStop(0.35, 'rgba(255,255,255,0.65)')
    grad.addColorStop(0.65, 'rgba(255,255,255,0.28)')
    grad.addColorStop(0.85, 'rgba(255,255,255,0.08)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(cx - r, cy - r, r * 2, r * 2)
  }

  const img = g.getImageData(0, 0, c.width, c.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]
    if (a === 0) continue
    d[i] = d[i + 1] = d[i + 2] = 255
    d[i + 3] = Math.floor(a * alpha + Math.random())
  }
  g.putImageData(img, 0, 0)
  return c
}

const FOG_SCALE = 2

function makeFogSprite(width, height, rand, alpha, [r, g, b]) {
  const n = Math.max(6, Math.round(width / (height * 0.45)))
  const puffs = []
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const body = Math.pow(Math.sin(t * Math.PI), 0.6) // 0 at the ends, 1 mid-bank
    const ry = height * (0.28 + 0.24 * body) * rand(0.8, 1.2)
    puffs.push({
      x: width * t + rand(-0.02, 0.02) * width,
      y: rand(-0.1, 0.1) * height,
      rx: ry * rand(1.8, 2.6),
      ry,
      weight: 0.35 + 0.65 * body,
    })
  }
  const pad = 2
  const minX = Math.min(...puffs.map(p => p.x - p.rx)) - pad
  const maxX = Math.max(...puffs.map(p => p.x + p.rx)) + pad
  const minY = Math.min(...puffs.map(p => p.y - p.ry)) - pad
  const maxY = Math.max(...puffs.map(p => p.y + p.ry)) + pad

  const c = document.createElement('canvas')
  c.width = Math.ceil(maxX - minX)
  c.height = Math.ceil(maxY - minY)
  const ctx = c.getContext('2d')
  for (const { x, y, rx, ry, weight } of puffs) {
    ctx.save()
    ctx.translate(x - minX, y - minY)
    ctx.scale(1, ry / rx)
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
    grad.addColorStop(0, `rgba(255,255,255,${0.3 * weight})`)
    grad.addColorStop(0.45, `rgba(255,255,255,${0.18 * weight})`)
    grad.addColorStop(0.75, `rgba(255,255,255,${0.06 * weight})`)
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2)
    ctx.restore()
  }

  const img = ctx.getImageData(0, 0, c.width, c.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]
    if (a === 0) continue
    d[i] = r; d[i + 1] = g; d[i + 2] = b
    d[i + 3] = Math.floor(a * alpha + Math.random())
  }
  ctx.putImageData(img, 0, 0)
  return c
}

// How far the phone is rolled in the plane of the screen, from where gravity points
// (degrees, positive with the right edge down), or null when it can't be told.
// Raw gamma isn't that: on an upright phone it jumps to ±90 for a small roll.
function screenRoll(e) {
  if (e.beta == null || e.gamma == null) return null
  const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180
  // "Down" in the device's own x (right) and y (up the screen).
  const dx = Math.cos(b) * Math.sin(g), dy = -Math.sin(b)
  // Into screen axes, for a screen turned to landscape.
  const o = (window.screen?.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180
  const sx = dx * Math.cos(o) - dy * Math.sin(o)
  const sDown = -(dx * Math.sin(o) + dy * Math.cos(o))
  if (sDown <= 0) return null // upside down
  const roll = Math.atan2(sx, sDown) * 180 / Math.PI
  // Lying flat, gravity barely touches the screen's plane and its direction is
  // noise: fade the roll out as the phone lowers toward the table.
  const inPlane = Math.hypot(sx, sDown)
  const fade = Math.min(1, Math.max(0, (inPlane - FLAT_FADE_FROM) / (FLAT_FADE_TO - FLAT_FADE_FROM)))
  return roll * fade
}

// How fast a drop or flake takes up a new lean, [far, near], per reference frame. Each has its
// own, so the rain bends into a tilt instead of turning as one sheet.
const RAIN_FOLLOW = [0.07, 0.24]
const SNOW_FOLLOW = [0.02, 0.07]
const PAUSED_MS = 1000  // a gap in the drawing this long starts over from how the phone is held
const FLAT_FADE_FROM = 0.25, FLAT_FADE_TO = 0.6 // in-plane share of gravity

const RAIN_EDGE = 32    // px past either side where a drop is out of sight, streak and all

// Rain is drawn finer than the page's own pixels, so its thin streaks stay smooth.
const RAIN_DPR = LOW_END ? 1 : 1.5

// How much of the rain is taken away behind words and bars, so its streaks don't cut through.
const CALM = [
  ['.app-place', 0.35],
  ['.alert-row', 0.35],
  ['.current-card', 0.2],
  ['.rain-soon', 0.5],
  ['.storm-card', 0.5],
  ['.card:has(> .hourly-tl)', 0.6],
  ['.card--daily', 0.6],
]
const CALM_EDGE = 24  // px either side of an edge over which that fades in

const ALPHA_STEPS = 6
const quantFactor = (v) => Math.round(v * ALPHA_STEPS) / ALPHA_STEPS

export const WeatherCanvas = memo(function WeatherCanvas({ code, gyro = true, hold = false }) {
  const scene = sceneFor(code)
  const snowTier = Math.min(3, Math.max(1, precipTier(code))) - 1
  const flakes = scene === 'snow' ? CFG.snow.counts[snowTier] : 0
  const rainShare = CFG[scene]?.share?.[precipTier(code) > 1 ? 1 : 0] ?? 1
  const rainWide = CFG[scene]?.wide?.[precipTier(code) > 1 ? 1 : 0] ?? 1
  const ref = useRef(null)
  const holdRef = useRef(hold)
  useEffect(() => { holdRef.current = hold }, [hold])
  const tilt = useRef(newTilt())
  const sensor = useRef(null)

  useEffect(() => {
    const t = tilt.current
    t.roll = null
    if (!scene || !gyro || typeof window.DeviceOrientationEvent === 'undefined') return

    // The sensor runs only while the sky is being drawn, and its latest reading is worked out
    // once a frame, however often it reports.
    let latest = null, turned = null, on = false
    const onOrient = (e) => { latest = e }
    const own = {
      listen(want) {
        if (want === on) return
        on = want
        if (on) window.addEventListener('deviceorientation', onOrient)
        else {
          window.removeEventListener('deviceorientation', onOrient)
          latest = turned = t.roll = null
        }
      },
      read() {
        if (!latest) return
        const roll = screenRoll(latest)
        latest = null
        if (roll == null || Number.isNaN(roll)) { t.roll = null; return }
        t.roll = roll
        // Portrait to landscape: the angle it's held at means something else now.
        const angle = window.screen?.orientation?.angle ?? window.orientation ?? 0
        if (turned !== null && turned !== angle) t.neutral = null
        turned = angle
      },
    }
    sensor.current = own
    return () => {
      own.listen(false)
      sensor.current = null
    }
  }, [scene, gyro])

  useEffect(() => {
    if (!scene) return
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const cfg = CFG[scene]
    let raf, flash = 0
    let fogClock = 0

    // Everything below works in the page's pixels; `scale` is how many of the canvas's each takes.
    const scale = isRainScene(scene) ? Math.min(window.devicePixelRatio || 1, RAIN_DPR) : 1
    let width = 0, height = 0
    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const rand = (a, b) => a + Math.random() * (b - a)
    const W = () => width
    const H = () => height

    // Where `v` falls in a [from, to] range, as a value in another.
    const across = (v, [a, b], [from, to]) => from + (to - from) * (v - a) / (b - a)

    // Reduced motion: the clouds are still drawn, they just hold still.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const streak = isRainScene(scene) ? makeStreakSprite(cfg.color) : null
    const flake = scene === 'snow' ? makeFlakeSprite(cfg.color) : null
    let particles
    if (isCloudScene(scene)) {
      particles = Array.from({ length: cfg.count }, (_, i) => {
        const w = rand(cfg.width[0], cfg.width[1])
        // Bigger clouds read as nearer: a little faster and a little brighter.
        const near = (w - cfg.width[0]) / (cfg.width[1] - cfg.width[0])
        const alpha = cfg.alpha[0] + (cfg.alpha[1] - cfg.alpha[0]) * (0.5 * Math.random() + 0.5 * near)
        return {
          // The opacity is baked into the sprite (dithered — see makeCloudSprite).
          sprite: makeCloudSprite(Math.round(w), rand, alpha),
          x: ((i + rand(0, 0.8)) / cfg.count) * (W() + w) - w,
          y: rand(-0.12, 0.6) * H(),
          spd: still ? 0 : cfg.speed[0] + (cfg.speed[1] - cfg.speed[0]) * (0.4 * Math.random() + 0.6 * near),
          alpha,
        }
      })
      // Far clouds first, so nearer ones pass over them.
      particles.sort((a, b) => a.sprite.width - b.sprite.width)
    } else if (isRainScene(scene)) {
      particles = cfg.layers.flatMap((layer) => Array.from({ length: Math.round(layer.count * rainShare) }, () => {
        const spd = rand(layer.speed[0], layer.speed[1])
        return {
          x: rand(-RAIN_EDGE, W() + RAIN_EDGE), y: rand(0, H()),
          len: rand(layer.len[0], layer.len[1]),
          spd,
          // Faster drops read as nearer, and answer a tilt sooner.
          lean: 0, follow: across(spd, [cfg.layers[0].speed[0], cfg.layers.at(-1).speed[1]], RAIN_FOLLOW),
          alpha: rand(0.45, 1) * layer.alpha,
          width: layer.width * rainWide * rand(0.75, 1.3),
        }
      }))
    } else if (scene === 'snow') {
      const [small, large] = cfg.sizes[cfg.counts.indexOf(flakes)]
      particles = Array.from({ length: flakes }, () => {
        const vy = rand(cfg.speed[0], cfg.speed[1])
        return {
          x: rand(0, W()), y: rand(0, H()),
          // The radius is out to the end of the blur.
          r: rand(small, large), vy,
          drift: rand(0, Math.PI * 2), ds: rand(0.004, 0.012),
          push: 0, follow: across(vy, cfg.speed, SNOW_FOLLOW),
          alpha: quantFactor(rand(0.4, 1)) * cfg.alpha,
        }
      })
    } else {
      particles = []
      cfg.layers.forEach((layer) => {
        const count = Math.max(2, layer.count - (LOW_END ? 1 : 0))
        for (let i = 0; i < count; i++) {
          const w = Math.min(cfg.maxWidth, W() * rand(cfg.width[0], cfg.width[1]))
          const h = rand(layer.height[0], layer.height[1])
          const sprite = makeFogSprite(w / FOG_SCALE, h / FOG_SCALE, rand, rand(layer.alpha[0], layer.alpha[1]), cfg.color)
          const dw = sprite.width * FOG_SCALE
          const dh = sprite.height * FOG_SCALE
          particles.push({
            sprite, dw, dh, layer,
            x: ((i + rand(0, 0.8)) / count) * (W() + dw) - dw,
            cy: rand(layer.y[0], layer.y[1]),
            spd: still ? 0 : rand(layer.speed[0], layer.speed[1]),
            phase: rand(0, Math.PI * 2),
            period: rand(cfg.breathe[0], cfg.breathe[1]),
          })
        }
      })
    }

    const rainClouds = !isRainScene(scene) ? [] : Array.from({ length: CFG.rainClouds.count }, (_, i) => {
      const c = CFG.rainClouds
      const sprite = makeCloudSprite(Math.round(rand(c.width[0], c.width[1])), rand, rand(c.alpha[0], c.alpha[1]))
      return {
        sprite,
        x: ((i + rand(0, 0.8)) / c.count) * (W() + sprite.width) - sprite.width,
        y: rand(c.y[0], c.y[1]) * H(),
        spd: still ? 0 : rand(c.speed[0], c.speed[1]),
      }
    })
    // Drawn last but painted under the rain, so the gaps cleared in the rain still show cloud.
    function drawRainClouds(k) {
      ctx.globalCompositeOperation = 'destination-over'
      for (const p of rainClouds) {
        p.x += p.spd * k
        if (p.x > W() + 20) p.x = -p.sprite.width - rand(0, 120)
        ctx.drawImage(p.sprite, Math.round(p.x), Math.round(p.y))
      }
      ctx.globalCompositeOperation = 'source-over'
    }

    const byAlpha = new Map()
    for (const p of particles) {
      const bucket = byAlpha.get(p.alpha)
      if (bucket) bucket.push(p)
      else byAlpha.set(p.alpha, [p])
    }
    const buckets = [...byAlpha].map(([alpha, ps]) => ({
      alpha, ps,
    }))

    let covered = false, coverCheckIn = 0
    const COVER_SEL =
      ':root[data-shell="mobile"] .settings-page.settled:not(.peeking):not(.settings-page--modal),' +
      ' :root[data-storm][data-shell="mobile"],' +
      ' .radar-iris:not(.radar-iris--on) > .radar-iris-circle .radar-expanded,' +
      ' .radar-iris--on'

    let displayMs = 1000 / 60
    let lastTick = 0, lastDraw = 0, ticks = 0

    const ICON_SELS = [
      '.splash-logo-icon :is(.weather-icon, .weather-icon-line)',
      '.current-card .current-icon :is(.weather-icon, .weather-icon-line)',
    ]
    // What to look for is found every few frames; a scroll in between only moves it.
    let findIn = 0, moved = true, iconEl = null, calmEls = []
    let iconBox = null, calmFills = [], canvasBox = null
    const shows = (el) => el && getComputedStyle(el).visibility !== 'hidden'
    function find() {
      iconEl = null
      for (const sel of ICON_SELS) {
        const icon = document.querySelector(sel)
        // Hidden under an open page, it needs no gap in the rain.
        if (!shows(icon)) continue
        const b = icon.getBoundingClientRect()
        if (b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < window.innerHeight) { iconEl = icon; break }
      }
      calmEls = []
      if (!isRainScene(scene)) return
      for (const [sel, calm] of CALM) {
        for (const el of document.querySelectorAll(sel)) if (shows(el)) calmEls.push({ el, calm })
      }
    }
    function measure() {
      if (findIn-- <= 0) {
        findIn = 15
        moved = true
        find()
      }
      if (!moved) return
      moved = false
      canvasBox = canvas.getBoundingClientRect()
      const icon = iconEl?.getBoundingClientRect()
      iconBox = icon && icon.width > 0 && icon.bottom > 0 && icon.top < window.innerHeight ? icon : null
      calmFills = []
      if (!canvasBox.height) return
      const sy = H() / canvasBox.height
      for (const { el, calm } of calmEls) {
        const b = el.getBoundingClientRect()
        if (!b.height || b.bottom < -CALM_EDGE || b.top > window.innerHeight + CALM_EDGE) continue
        const top = (b.top - canvasBox.top - CALM_EDGE) * sy
        const height = (b.height + CALM_EDGE * 2) * sy
        const edge = Math.min(0.5, CALM_EDGE * sy / height)
        const fill = ctx.createLinearGradient(0, top, 0, top + height)
        fill.addColorStop(0, 'rgba(0,0,0,0)')
        fill.addColorStop(edge, `rgba(0,0,0,${calm})`)
        fill.addColorStop(1 - edge, `rgba(0,0,0,${calm})`)
        fill.addColorStop(1, 'rgba(0,0,0,0)')
        calmFills.push({ fill, top, height })
      }
    }

    function calmBehindWords() {
      ctx.globalCompositeOperation = 'destination-out'
      for (const { fill, top, height } of calmFills) {
        ctx.fillStyle = fill
        ctx.fillRect(0, top, W(), height)
      }
      ctx.globalCompositeOperation = 'source-over'
    }

    function clearAroundIcon() {
      if (!iconBox || !canvasBox?.width || !canvasBox?.height) return
      // From screen pixels into this canvas's own pixels.
      const sx = W() / canvasBox.width
      const sy = H() / canvasBox.height
      const cx = (iconBox.left + iconBox.width / 2 - canvasBox.left) * sx
      const cy = (iconBox.top + iconBox.height / 2 - canvasBox.top) * sy
      const rad = Math.max(iconBox.width * sx, iconBox.height * sy) * 0.75
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
      g.addColorStop(0, 'rgba(0,0,0,1)')
      g.addColorStop(0.7, 'rgba(0,0,0,1)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = g
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2)
      ctx.globalCompositeOperation = 'source-over'
    }

    function draw(now) {
      raf = requestAnimationFrame(draw)
      if (lastTick) {
        const dt = now - lastTick
        if (dt > 0 && dt < 50) displayMs += (dt - displayMs) * 0.1
      }
      lastTick = now
      const stride = Math.max(1, Math.floor(1000 / displayMs / TARGET_FPS + 0.1))
      if (++ticks % stride) return

      if (coverCheckIn-- <= 0) {
        coverCheckIn = 4
        covered = !!document.querySelector(COVER_SEL)
      }
      if (covered || holdRef.current || document.documentElement.dataset.boot) { lastDraw = 0; sensor.current?.listen(false); return }
      sensor.current?.listen(true)
      if (!lastDraw || now - lastDraw > PAUSED_MS) recentre(tilt.current)
      const k = lastDraw ? Math.min(MAX_STEP, (now - lastDraw) / REF_FRAME_MS) : 1
      lastDraw = now
      ctx.clearRect(0, 0, W(), H())

      // Once per frame; every scene reads this.
      const t = tilt.current
      sensor.current?.read()
      stepTilt(t, k * REF_FRAME_MS / 1000)
      const windX = Math.sin(t.cur) // sideways push from the current lean

      if (isCloudScene(scene)) {
        for (const p of particles) {
          p.x += (p.spd + (still ? 0 : windX * 0.2)) * k
          const w = p.sprite.width
          if (p.x > W() + 20) { p.x = -w - rand(0, 120); p.y = rand(-0.12, 0.6) * H() }
          else if (p.x < -w - 140) p.x = W()
          ctx.drawImage(p.sprite, Math.round(p.x), Math.round(p.y))
        }
      } else if (isRainScene(scene)) {
        const span = W() + RAIN_EDGE * 2
        for (const p of particles) {
          // Straight down, unless the phone is tilted: nothing else leans the rain.
          p.lean += (t.cur - p.lean) * (1 - Math.pow(1 - p.follow, k))
          const vx = Math.sin(p.lean), vy = Math.cos(p.lean)
          p.x += vx * p.spd * k; p.y += vy * p.spd * k
          // Rain always comes in at the top. One that slides off a side carries on from the
          // other, out of sight, so it stays as thick everywhere however far it leans.
          if (p.y > H() + p.len) { p.y = rand(-20, 0); p.x = rand(-RAIN_EDGE, W() + RAIN_EDGE) }
          else if (p.x < -RAIN_EDGE) p.x += span
          else if (p.x > W() + RAIN_EDGE) p.x -= span
          // The streak's own axes: down it is the way the drop falls, and its lower end is the drop.
          ctx.setTransform(vy * scale, -vx * scale, vx * scale, vy * scale, p.x * scale, p.y * scale)
          ctx.globalAlpha = p.alpha
          ctx.drawImage(streak, -p.width / 2, -p.len, p.width, p.len)
        }
        ctx.globalAlpha = 1
        ctx.setTransform(scale, 0, 0, scale, 0, 0)
        measure()
        calmBehindWords()
        // After the calming, so lightning still lights the whole sky evenly.
        if (scene === 'storm') {
          if (flash > 0) {
            ctx.fillStyle = `rgba(255,255,255,${flash * 0.12})`
            ctx.fillRect(0, 0, W(), H())
            flash -= 0.05 * k
          } else if (Math.random() < 0.003 * k) {
            flash = 1
          }
        }
        clearAroundIcon()
        drawRainClouds(k)
      } else if (scene === 'snow') {
        for (const { alpha, ps } of buckets) {
          ctx.globalAlpha = alpha
          for (const p of ps) {
            p.drift += p.ds * k
            // Faster-falling flakes get carried further by the tilt, like real wind, and sooner.
            p.push += (windX - p.push) * (1 - Math.pow(1 - p.follow, k))
            p.x += (Math.sin(p.drift) * 0.4 + p.push * (p.vy + 1) * 1.5) * k
            p.y += p.vy * k
            if (p.y > H() + p.r) { p.y = -p.r; p.x = rand(0, W()) }
            if (p.x < -p.r) p.x = W() + p.r
            if (p.x > W() + p.r) p.x = -p.r
            ctx.drawImage(flake, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2)
          }
        }
        ctx.globalAlpha = 1
        measure()
        clearAroundIcon()
      } else {
        fogClock += k * REF_FRAME_MS
        for (const p of particles) {
          p.x += (p.spd + (still ? 0 : windX * 0.15)) * k
          if (p.x > W() + 20) {
            p.x = -p.dw - rand(0, 160)
            p.cy = rand(p.layer.y[0], p.layer.y[1])
          } else if (p.x < -p.dw - 180) p.x = W()
          ctx.globalAlpha = still ? 1 : 0.72 + 0.28 * Math.sin(p.phase + fogClock * 2 * Math.PI / p.period)
          // Whole pixels, as for the clouds.
          ctx.drawImage(p.sprite, Math.round(p.x), Math.round(p.cy * H() - p.dh / 2), p.dw, p.dh)
        }
        ctx.globalAlpha = 1
      }
    }

    const remeasure = () => { moved = true }
    const ro = new ResizeObserver(() => { findIn = 0 })
    ro.observe(canvas)
    window.addEventListener('scroll', remeasure, { passive: true })

    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('scroll', remeasure)
      window.removeEventListener('resize', resize)
    }
  }, [scene, flakes, rainShare, rainWide])

  if (!scene) return null
  return <canvas ref={ref} data-scene={scene} className={`weather-canvas${hold ? ' weather-canvas--held' : ''}`} />
})
