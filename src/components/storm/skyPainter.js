// Paints the Storm Center's sky and the place under it from a scene (utils/stormScene.js),
// easing from one to the next. The sky and ground are a shader; what stands on the ground
// (scenery/), rain, snow and lightning go on a second canvas in front.
import { LOW_END } from '../../utils/device'
import { isPageMoving } from '../../utils/growPage'
import { makeStreakSprite } from '../../utils/rainStreak'
import rangeUrl from './range.webp'
import { makeScenery } from './scenery'
import { FLICKER_S, lerp, lightOn, powerAt, powerOut } from './scenery/shared'
import { shadersFor, VERTEX } from './skyShader'

const SKY_FPS = LOW_END ? 15 : 30
const SKY_MAX_PX = 900000
const GROUND_MAX_PX = 3600000
const LIE_PX = [256, 128]
// How finely to draw, in canvas pixels to a page pixel: the clouds are soft and needn't be
// full size, and the ground is as sharp as the screen, up to `ground`.
const LEVELS = [{ sky: 0.75, ground: 2 }, { sky: 0.6, ground: 1.5 }, { sky: 0.5, ground: 1 }]
// Where this device draws comfortably, found out as it goes, and kept while the app is open.
let level = LOW_END ? 2 : 0
const LATE_MS = 24    // a frame that took longer than this was late
const SETTLE_S = 2    // the page is still loading at first, which says nothing about the sky
const EASE_S = 0.7
// Rain at three depths, as on the home screen (WeatherCanvas.jsx): a fine haze far off, clear
// streaks, and a few close by, wide, fast and out of focus. `count` is a downpour's. Speeds are view
// heights a second, lengths view heights.
const RAIN = [
  { count: LOW_END ? 90 : 190, alpha: 0.34, speed: [0.95, 1.35], len: [0.020, 0.040], width: 1.8 },
  { count: LOW_END ? 36 : 76, alpha: 0.52, speed: [1.6, 2.2], len: [0.050, 0.086], width: 3.8 },
  { count: LOW_END ? 7 : 14, alpha: 0.24, speed: [2.7, 3.5], len: [0.12, 0.20], width: 9 },
]
const RAIN_TONES = { day: [226, 236, 246], night: [186, 204, 232] }
const MAX_DEBRIS = LOW_END ? 18 : 34
const MAX_FLAKES = LOW_END ? 120 : 260
const UNIFORMS = ['uRes', 'uHorizon', 'uTime', 'uDrift', 'uDay', 'uCloud', 'uDark', 'uLoom', 'uFog', 'uGround', 'uPile', 'uBlown', 'uSlush', 'uFunnel', 'uTouch', 'uFlash', 'uFlashX', 'uSway', 'uGust', 'uSpot', 'uWarm', 'uAspect', 'uCut']

const rand = (a, b) => a + Math.random() * (b - a)

// Only starts it off: a phone can take half a second over a shader, and asking how it went
// (LINK_STATUS) would hold the whole page up until it's done.
function startProgram(gl, fragment) {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'p')
  gl.linkProgram(program)
  return program
}

function makeTexture(gl) {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
    gl.texParameteri(gl.TEXTURE_2D, key, value)
  }
  const frame = gl.createFramebuffer()
  let size = ''
  return {
    texture,
    frame,
    fit([w, h]) {
      if (size === `${w},${h}`) return
      size = `${w},${h}`
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    },
  }
}

// The mountains' picture, asked for once. `null` while it's on its way; without it there are none.
let range = null
let asked = null
function askForRange() {
  asked ??= new Promise((done) => {
    const img = new Image()
    img.onload = () => { range = img; done() }
    img.onerror = () => { range = new ImageData(1, 1); done() }
    img.src = rangeUrl
  })
}

// The lie of the ground and the sky are drawn small into textures, then the ground over them
// at full size. `ready()` is null if it can't be drawn at all.
function makeSky(canvas, shaders, peaks, legs) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
  if (!gl) return null
  const later = gl.getExtension('KHR_parallel_shader_compile')
  const programs = [shaders.lie, shaders.sky, shaders.ground].map((f) => startProgram(gl, f))
  gl.flush() // or it may wait for a first frame, which is waiting for it
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const lie = makeTexture(gl)
  const sky = makeTexture(gl)
  let passes = null
  if (peaks) askForRange()

  const ready = () => {
    if (passes) return true
    if (peaks && !range) return false
    if (later && !programs.every((p) => gl.getProgramParameter(p, later.COMPLETION_STATUS_KHR))) return false
    if (!programs.every((p) => gl.getProgramParameter(p, gl.LINK_STATUS))) {
      if (import.meta.env.DEV && !gl.isContextLost()) console.error(programs.flatMap((p) => gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s))).join('\n'))
      return null
    }
    passes = programs.map((program) => ({ program, at: Object.fromEntries(UNIFORMS.map((u) => [u, gl.getUniformLocation(program, u)])) }))
    gl.useProgram(programs[2])
    gl.uniform1i(gl.getUniformLocation(programs[2], 'uSky'), 0)
    gl.uniform1i(gl.getUniformLocation(programs[2], 'uLie'), 1)
    if (peaks) {
      gl.uniform1i(gl.getUniformLocation(programs[2], 'uRange'), 2)
      gl.activeTexture(gl.TEXTURE2)
      makeTexture(gl)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, range)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    }
    return true
  }
  const pass = ({ program, at }, target, [w, h], values) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.viewport(0, 0, w, h)
    gl.useProgram(program)
    gl.uniform2f(at.uRes, w, h)
    for (const [name, v] of Object.entries(values)) gl.uniform1f(at[name], v)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  // Where the pier stands goes by the shape of the view.
  let legsFor = 0
  const placeLegs = (aspect) => {
    if (!legs || legsFor === aspect) return
    legsFor = aspect
    const all = legs(aspect)
    gl.useProgram(programs[2])
    gl.uniform3fv(gl.getUniformLocation(programs[2], 'uLegs'), all.flat())
    gl.uniform2f(gl.getUniformLocation(programs[2], 'uPier'), Math.max(...all.map(([x, , r]) => x + Math.abs(r) * 5)), Math.min(...all.map(([, y, r]) => y - Math.abs(r) * 12)))
  }
  const bind = (unit, texture) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  }
  return {
    gl,
    ready,
    draw(skySize, values) {
      placeLegs(values.uAspect)
      gl.activeTexture(gl.TEXTURE0)
      lie.fit(LIE_PX)
      sky.fit(skySize)
      // A texture can't be read while it's being drawn to.
      bind(1, null)
      bind(0, null)
      pass(passes[0], lie.frame, LIE_PX, values)
      pass(passes[1], sky.frame, skySize, values)
      bind(0, sky.texture)
      bind(1, lie.texture)
      pass(passes[2], null, [canvas.width, canvas.height], values)
    },
  }
}

function bolt(x, y0, y1) {
  const points = [[x, y0]]
  let at = x
  const steps = 14
  for (let k = 1; k <= steps; k++) {
    at += rand(-1, 1) * (y1 - y0) * 0.055
    points.push([at, lerp(y0, y1, k / steps)])
  }
  const forks = [4, 7].map((k) => {
    const [fx, fy] = points[k + Math.floor(rand(0, 3))]
    const dir = Math.random() < 0.5 ? -1 : 1
    return Array.from({ length: 6 }, (_, n) => [fx + dir * n * rand(6, 13), fy + n * rand(8, 17)])
  })
  return [points, ...forks]
}

/**
 * `horizon` is the skyline, in view heights from the bottom, and `place` the kind of
 * country under it (utils/stormPlace.js). `coveredFrom()` is how far down the view, in px, the
 * page in front closes over it, if it does. Returns { set, resize, moved, start, stop, still,
 * dispose }: `set(scene, jump)` is what to ease toward, `moved()` says the page in front has
 * scrolled, `still()` draws once.
 * `onSky(drawn)` says whether there is a drawn sky, now and whenever that changes.
 * `onShown()` comes when the picture first goes up.
 */
export function createStormSky({ sky: skyCanvas, front, horizon, wide, place, coveredFrom, onSky, onShown }) {
  const shaders = shadersFor(place)
  const peaks = !!place.peaks && place.kind !== 'coast'
  const scenery = makeScenery(place, wide)
  const legs = scenery.legs && ((aspect) => scenery.legs(horizon, aspect))
  let sky = makeSky(skyCanvas, shaders, peaks, legs)
  const ctx = front.getContext('2d')
  let now = null
  let goal = null
  let w = 0
  let h = 0
  let skySize = [1, 1]
  let raf = 0
  let last = 0
  let sinceSky = Infinity
  let time = rand(0, 40)
  let drift = rand(0, 60)
  let sway = 0
  let turned = FLICKER_S // seconds since the power went or came back
  let strike = null // { x, age, paths }
  let nextStrike = 2.5
  let lost = false
  let clear = Infinity // how far down it's in view, in px
  let look = 0         // seconds until that's measured again
  let late = 0         // the share of frames lately that were late
  let settle = SETTLE_S
  let waiting = 0
  const drops = RAIN.map((layer) => Array.from({ length: layer.count }, () => ({
    x: Math.random(), y: rand(0, 1.1), speed: rand(...layer.speed), len: rand(...layer.len), width: layer.width * rand(0.75, 1.3), alpha: layer.alpha * rand(0.55, 1.1),
  })))
  const streaksOf = { day: makeStreakSprite(RAIN_TONES.day), night: makeStreakSprite(RAIN_TONES.night) }
  const flakes = Array.from({ length: MAX_FLAKES }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() ** 1.6, sway: rand(0, 6.28) }))

  // What a gale carries past: leaves and scraps, and streaks of blown rain or dust.
  const debris = Array.from({ length: MAX_DEBRIS }, () => ({ x: Math.random(), y: rand(0.30, 0.98), z: rand(0.3, 1), turn: rand(0, 6.28), spin: rand(5, 14) * (Math.random() < 0.5 ? -1 : 1) }))
  const streaks = Array.from({ length: 16 }, () => ({ x: rand(-0.5, 1), y: rand(0.12, 0.95), z: rand(0.4, 1) }))

  // The system can take the graphics back at any time: in the background, or with too many
  // maps open. Asking to keep it (preventDefault) brings a restored event later.
  const onLost = (e) => {
    e.preventDefault()
    lost = true
    skyCanvas.style.visibility = 'hidden'
    onSky?.(false)
  }
  const onRestored = () => {
    sky = makeSky(skyCanvas, shaders, peaks, legs)
    lost = false
    skyCanvas.style.visibility = ''
    onSky?.(!!sky)
    sinceSky = Infinity
    if (!raf) still()
  }
  skyCanvas.addEventListener('webglcontextlost', onLost)
  skyCanvas.addEventListener('webglcontextrestored', onRestored)

  // Nothing shows until all of it can.
  let revealed = false
  const reveal = () => {
    if (revealed) return
    revealed = true
    for (const c of [skyCanvas, front]) c.classList.add('is-on')
    onShown?.()
  }
  onSky?.(!!sky)
  if (!sky) reveal()

  const resize = (width, height) => {
    w = width
    h = height
    const dpr = Math.min(window.devicePixelRatio || 1, LOW_END ? 1.5 : 2)
    front.width = Math.round(w * dpr)
    front.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const sized = (most, px) => {
      const scale = Math.min(most, Math.sqrt(px / Math.max(1, w * h)))
      return [w, h].map((v) => Math.max(1, Math.round(v * scale)))
    }
    skySize = sized(LEVELS[level].sky, SKY_MAX_PX);
    [skyCanvas.width, skyCanvas.height] = sized(Math.min(window.devicePixelRatio || 1, LEVELS[level].ground), GROUND_MAX_PX)
    sinceSky = Infinity
  }

  const flashAt = () => {
    if (!strike) return 0
    // One bright beat, one dimmer after-beat, then gone.
    const a = strike.age
    return (Math.exp(-a * 9) + (a > 0.16 ? 0.5 * Math.exp(-(a - 0.16) * 7) : 0)) * strike.power
  }

  // Whether it drew.
  const drawSky = () => {
    if (!sky || lost) return false
    const ready = sky.ready()
    if (ready === null && !sky.gl.isContextLost()) {
      sky = null
      onSky?.(false)
      reveal()
    }
    if (!ready) return false
    sky.draw(skySize, {
      uHorizon: horizon,
      uTime: time,
      uDrift: drift,
      uDay: now.day,
      uCloud: now.cloud,
      uDark: now.dark,
      uLoom: now.loom,
      uFog: now.fog,
      uGround: now.ground,
      uPile: now.pile,
      uBlown: now.blown,
      uSlush: now.slush,
      uFunnel: now.funnel,
      uTouch: now.touch,
      uFlash: flashAt(),
      uFlashX: strike ? strike.x : 0,
      uSway: sway,
      uGust: Math.min(1, now.gust / 60),
      uSpot: scenery.spot?.(w / h) ?? 0,
      uWarm: scenery.warm ?? 1,
      uAspect: w / h,
      // A little under the edge too, for its round corners and for a page pulled down.
      uCut: 1 - (clear + 48) / h,
    })
    reveal()
    return true
  }

  const drawRain = (dt) => {
    if (now.rain < 0.01) return
    // Straight down, until there's wind enough to drive it.
    const lean = Math.min(0.9, Math.max(0, now.gust - 20) / 70)
    const streak = now.day > 0.5 ? streaksOf.day : streaksOf.night
    ctx.save()
    ctx.transform(1, 0, lean, 1, 0, 0)
    for (const layer of drops) {
      const falling = layer.length * now.rain
      layer.forEach((d, k) => {
        if (k >= falling) return
        d.y += dt * d.speed
        d.x += (dt * d.speed * lean * h) / w
        if (d.y - d.len > 1) { d.y = rand(-0.1, 0); d.x = Math.random() }
        if (d.x > 1.05) d.x -= 1.1
        // The last ones come and go softly as it picks up or eases.
        ctx.globalAlpha = Math.min(1, d.alpha * Math.min(1, (falling - k) / 6))
        const [y, len] = [d.y * h, d.len * h]
        ctx.drawImage(streak, d.x * w - lean * y - d.width / 2, y - len, d.width, len)
      })
    }
    ctx.restore()
  }

  const drawSnow = (dt) => {
    const count = Math.round(MAX_FLAKES * now.snow)
    if (!count) return
    const push = now.gust / 70
    ctx.fillStyle = `rgba(255,255,255,${lerp(0.72, 0.92, now.day)})`
    ctx.beginPath()
    for (let k = 0; k < count; k++) {
      const f = flakes[k]
      const fall = 0.05 + f.z * 0.17
      f.y += dt * fall * (1 + push * 0.8)
      f.x += (dt * (push * (0.12 + f.z * 0.55) + Math.sin(time * 0.9 + f.sway) * 0.015) * h) / w
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random() }
      if (f.x > 1.03) f.x -= 1.06
      else if (f.x < -0.03) f.x += 1.06
      const r = 0.7 + f.z * 2.7
      ctx.moveTo(f.x * w + r, f.y * h)
      ctx.arc(f.x * w, f.y * h, r, 0, 6.29)
    }
    ctx.fill()
  }

  // From a gale up: nothing under 45 mph, all of it by 80.
  const drawWind = (dt) => {
    const force = Math.min(1, Math.max(0, (now.gust - 45) / 35))
    if (!force) return
    const lit = now.day > 0.5
    ctx.lineCap = 'round'
    for (const s of streaks) {
      s.x += (dt * (1.1 + s.z * 1.5) * h) / w
      if (s.x > 1.1) { s.x = rand(-1.2, -0.5); s.y = rand(0.12, 0.95) }
      const len = h * (0.14 + 0.22 * s.z)
      const [x, y] = [s.x * w, s.y * h]
      const g = ctx.createLinearGradient(x - len, 0, x, 0)
      const tone = lit ? '236,242,248' : '176,196,222'
      g.addColorStop(0, `rgba(${tone},0)`)
      g.addColorStop(0.7, `rgba(${tone},${0.17 * force * s.z})`)
      g.addColorStop(1, `rgba(${tone},0)`)
      ctx.strokeStyle = g
      ctx.lineWidth = 1 + s.z * 2.2
      ctx.beginPath()
      ctx.moveTo(x - len, y - len * 0.05)
      ctx.quadraticCurveTo(x - len * 0.5, y + Math.sin(time * 2 + s.y * 20) * 7, x, y + len * 0.05)
      ctx.stroke()
    }
    // Snow has buried the leaves.
    if (now.ground > 0.4) return
    ctx.fillStyle = lit ? 'rgba(58,50,36,0.85)' : 'rgba(10,14,20,0.85)'
    ctx.beginPath()
    for (const d of debris.slice(0, Math.round(MAX_DEBRIS * force))) {
      d.x += (dt * (0.55 + d.z * 0.95) * h) / w
      d.y += dt * (0.05 + Math.sin(time * 3 + d.turn) * 0.13)
      d.turn += dt * d.spin
      if (d.x > 1.05 || d.y > 1.03) { d.x = rand(-0.4, -0.03); d.y = rand(0.30, 0.95) }
      const r = (1.4 + d.z * 3.4)
      const [c, n] = [Math.cos(d.turn) * r, Math.sin(d.turn) * r]
      const flat = 0.35 + 0.3 * Math.abs(Math.sin(d.turn * 0.7)) // turning edge on
      const [x, y] = [d.x * w, d.y * h]
      ctx.moveTo(x + c, y + n)
      ctx.lineTo(x - n * flat, y + c * flat)
      ctx.lineTo(x - c, y - n)
      ctx.lineTo(x + n * flat, y - c * flat)
    }
    ctx.fill()
  }

  const drawBolt = () => {
    if (!strike?.paths || strike.age > 0.32) return
    const a = Math.max(0, 1 - strike.age / 0.32)
    ctx.lineJoin = 'round'
    for (const [width, color] of [[9, `rgba(150,170,255,${0.16 * a})`], [2, `rgba(246,248,255,${a})`]]) {
      ctx.strokeStyle = color
      strike.paths.forEach((path, k) => {
        ctx.lineWidth = k ? width * 0.55 : width
        ctx.beginPath()
        path.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
        ctx.stroke()
      })
    }
  }

  // Whatever stands on the hill stands in the snow, not on it: what's in front of the ridge is
  // taken away as the snow comes, and the snow behind shows.
  const bury = (env) => {
    if (now.ground < 0.01) return
    ctx.save()
    ctx.globalAlpha = Math.min(1, now.ground)
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x < w + 6; x += 6) ctx.lineTo(x, env.hill(x))
    ctx.lineTo(w + 6, h)
    ctx.fill()
    ctx.restore()
  }

  const paint = (dt) => {
    ctx.clearRect(0, 0, w, h)
    drawBolt()
    const view = { w, h, horizon, time, sway }
    const env = { ...lightOn(now, view), dt, to: lightOn(goal, view) }
    scenery.draw(ctx, env)
    if (sky && place.kind !== 'coast') bury(env)
    drawWind(dt)
    drawRain(dt)
    drawSnow(dt)
  }

  const step = (dt) => {
    const t = 1 - Math.exp(-dt / EASE_S)
    for (const key of Object.keys(goal)) now[key] = lerp(now[key], goal[key], t)
    turned += dt
    now.power = powerAt(!goal.power, turned)
    time += dt
    drift += dt * (0.006 + now.gust * 0.00045)
    sway += dt * (0.25 + now.gust * 0.035)
    scenery.step(dt, now)

    if (strike) {
      strike.age += dt
      if (strike.age > 1.2) strike = null
    }
    const near = goal.thunder > 0
    if (near || goal.farThunder > 0) {
      nextStrike -= dt
      if (nextStrike <= 0 && !strike) {
        const x = rand(-0.4, 0.4) * (w / h)
        const seen = near && Math.random() < 0.6
        strike = {
          x,
          age: 0,
          power: near ? rand(0.55, 0.9) : 0.35,
          paths: seen ? bolt((x + w / h / 2) * h, h * 0.06, h * (1 - horizon) - 4) : null,
        }
        nextStrike = !near ? rand(6, 14) : now.gust >= 55 ? rand(2, 5.5) : rand(5, 11)
      }
    }
  }

  // Frames that keep coming late mean it's too much for this device: draw it less finely.
  const keepPace = (dt) => {
    settle -= dt
    if (settle > 0) return
    late = lerp(late, dt * 1000 > LATE_MS ? 1 : 0, 0.02)
    if (late < 0.4 || level === LEVELS.length - 1) return
    level++
    late = 0
    settle = SETTLE_S
    resize(w, h)
  }

  const frame = (ts) => {
    raf = requestAnimationFrame(frame)
    // It holds still as the page opens or closes, to leave the phone room for that.
    if (isPageMoving()) { last = ts; return }
    const dt = Math.min(0.1, (ts - last) / 1000)
    if (LOW_END && dt < 1 / 32) return
    last = ts
    if (!now || !w) return
    keepPace(dt)
    sinceSky += dt
    const due = sinceSky >= 1 / SKY_FPS - 0.004
    look -= dt
    if (due && look <= 0) { look = 1; clear = coveredFrom?.() ?? Infinity }
    // Read past it, and it waits: only the bar at the top is left over it.
    if (clear < 60) return
    step(dt)
    if (due && drawSky()) sinceSky = 0
    paint(dt)
  }

  const still = () => {
    clearTimeout(waiting)
    if (!goal || !w) return
    now = { ...goal }
    strike = null
    clear = Infinity
    if (!drawSky() && sky && !lost) waiting = setTimeout(still, 50)
    paint(0)
  }

  return {
    set(scene, jump = false) {
      const power = powerOut(scene) ? 0 : 1
      if (goal && goal.power !== power) turned = 0
      goal = { ...scene, power }
      if (jump || !now) { now = { ...goal }; turned = FLICKER_S }
    },
    resize,
    moved() { look = 0 },
    start() {
      if (raf) return
      clearTimeout(waiting)
      last = performance.now()
      settle = SETTLE_S
      look = 0
      raf = requestAnimationFrame(frame)
    },
    stop() {
      cancelAnimationFrame(raf)
      raf = 0
    },
    still,
    dispose() {
      cancelAnimationFrame(raf)
      raf = 0
      clearTimeout(waiting)
      skyCanvas.removeEventListener('webglcontextlost', onLost)
      skyCanvas.removeEventListener('webglcontextrestored', onRestored)
      sky?.gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
