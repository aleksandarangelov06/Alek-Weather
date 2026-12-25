// An icon taken apart for the APK's launch screen, which has no stylesheet to move it: each
// piece that moves on its own as a picture, and how it moves, sampled from the page's own
// animations. BootMotion.kt puts it back together.
import { freezeIcon, viewBoxWithPad } from './bootWeather'

const SAMPLES = 100 // a step per percent, so keyframes fall right on them
const BUSY_FRAMES = 8 // more keyframes than this is quick moments in a long loop (the lightning)
const BUSY_STEP_MS = 34
const DRAWN = 'path, circle, ellipse, rect, line, polyline, polygon, image, use'

const round = (n) => Math.round(n * 1e4) / 1e4
const flat = (m) => [m.a, m.b, m.c, m.d, m.e, m.f].map(round)
const breathe = () => new Promise((go) => setTimeout(go, 0))

const animationsOf = (svg) => svg.getAnimations?.({ subtree: true }).filter((a) => a.animationName) ?? []

/** One loop of `animation`: its values from start to end, evenly spaced. */
function sample(animation) {
  const { effect } = animation
  const el = effect.target
  const { delay, duration, direction } = effect.getTiming()
  const frames = effect.getKeyframes()
  const moves = frames.some((f) => 'transform' in f)
  const fades = frames.some((f) => 'opacity' in f)
  const period = duration * (direction.startsWith('alternate') ? 2 : 1)
  // The start of a loop past zero: before that, one with a head start (a negative delay) is off.
  const start = delay + Math.max(0, Math.ceil(-delay / period)) * period
  const steps = frames.length > BUSY_FRAMES ? Math.max(SAMPLES, Math.round(period / BUSY_STEP_MS)) : SAMPLES
  const css = getComputedStyle(el)
  const transform = []
  const opacity = []
  for (let i = 0; i <= steps; i++) {
    // The last is the end of this loop, not the start of the next.
    animation.currentTime = start + (i < steps ? (period * i) / steps : period - 0.01)
    if (moves) transform.push(...flat(new DOMMatrix(css.transform)))
    if (fades) opacity.push(round(Number(css.opacity)))
  }
  return { el, delay, period, transform: moves ? transform : null, opacity: fades ? opacity : null }
}

/**
 * Where an animated element's motion happens, in the icon's units, with everything at rest:
 * a point of the picture moves by `to` · its transform · `from`.
 */
function pivot(svg, el) {
  const css = getComputedStyle(el)
  const rest = new DOMMatrix(css.transform)
  const view = svg.viewBox.baseVal
  let at
  if (el === svg) {
    at = new DOMMatrix().translate(view.x + view.width / 2, view.y + view.height / 2)
  } else {
    const [x, y] = css.transformOrigin.split(' ').map(parseFloat)
    const box = css.transformBox === 'fill-box' ? el.getBBox() : view
    const onScreen = (e) => DOMMatrix.fromMatrix(e.getScreenCTM())
    at = onScreen(svg).inverse().multiply(onScreen(el.parentNode)).translate(box.x + x, box.y + y)
  }
  return { to: flat(at), from: flat(at.multiply(rest).inverse()) }
}

/** The icon's pieces in the order they're painted, those that move together as one. */
export function groupPieces(chains) {
  const groups = []
  chains.forEach((chain, i) => {
    const last = groups[groups.length - 1]
    if (last && last.chain.join() === chain.join()) last.pieces.push(i)
    else groups.push({ chain, pieces: [i] })
  })
  return groups
}

/** The part of a drawn piece that isn't empty, or null when it all is. */
function inkBounds(ctx, px) {
  const { data } = ctx.getImageData(0, 0, px, px)
  let left = px, top = px, right = -1, bottom = -1
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      if (!data[(y * px + x) * 4 + 3]) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 }
}

async function drawPiece(source, px, view) {
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, px, px)
  const ink = inkBounds(ctx, px)
  if (!ink) return null
  const cut = document.createElement('canvas')
  cut.width = ink.width
  cut.height = ink.height
  cut.getContext('2d').drawImage(canvas, -ink.left, -ink.top)
  const blob = await new Promise((done) => cut.toBlob(done, 'image/webp', 0.92))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (const b of bytes) text += String.fromCharCode(b)
  const unit = view.width / px
  return {
    at: [view.x + ink.left * unit, view.y + ink.top * unit, ink.width * unit, ink.height * unit].map(round),
    image: btoa(text),
  }
}

/**
 * Takes apart the icon `svg`, which is on the page with its animations running, and leaves it
 * at rest. Null when nothing in it moves. Works in short steps, so the page keeps going.
 */
export async function captureMotion(svg, px) {
  const animations = animationsOf(svg)
  if (!animations.length) return null
  animations.forEach((a) => a.pause())
  const tracks = []
  for (const a of animations) {
    const track = sample(a)
    // The cloud's dip under the lightning is a `translate`, which the launch screen leaves out.
    if (track.transform || track.opacity) tracks.push(track)
    await breathe()
  }
  animations.forEach((a) => a.cancel())
  if (!svg.isConnected) return null

  const pieces = [...svg.querySelectorAll(DRAWN)].filter((el) => !el.closest('defs'))
  const chains = pieces.map((piece) => {
    const chain = []
    for (let el = piece; el; el = el === svg ? null : el.parentNode) {
      tracks.forEach((t, i) => { if (t.el === el) chain.unshift(i) })
    }
    return chain
  })
  const motions = tracks.map(({ el, delay, period, transform, opacity }) => ({ delay, period, transform, opacity, ...pivot(svg, el) }))
  const fading = new Set(tracks.filter((t) => t.opacity).map((t) => t.el))
  const sources = groupPieces(chains).map(({ chain, pieces: own }) => ({
    chain,
    source: freezeIcon(svg, px, { only: new Set(own.map((i) => pieces[i])), solid: fading }),
  }))

  const view = viewBoxWithPad(svg)
  const layers = []
  for (const { chain, source } of sources) {
    const drawn = await drawPiece(source, px, view)
    if (drawn) layers.push({ motions: chain, ...drawn })
    await breathe()
  }
  return { view: [view.x, view.y, view.width, view.height], motions, layers }
}
