// The weather the launch screen opens in. A cold start has nothing but what was saved last
// time, so after each forecast the app saves the next day's hours for the place it opens to:
// each hour's icon and sky. public/boot-sky.js and the APK's BootLook.kt pick the hour the
// launch falls in, so a morning launch isn't dressed in last night's moon.
import { skyClass } from '../app/sky'
import { placeName } from './location'
import { samePlace } from './notifications'
import { getIconSet } from './iconSet'
import { APP_VERSION } from './version'
import { getWeatherInfo } from './weatherCodes'

const PLAN_KEY = 'alek-weather-boot'
const ICONS_KEY = 'alek-weather-boot-icons'
const ART_KEY = 'alek-weather-boot-art' // which icons are saved, and how they were drawn
const OLD_SKY_KEY = 'alek-weather-boot-sky'

const HOUR_MS = 60 * 60 * 1000
const PLAN_HOURS = 24
/** A live reading speaks for the weather this long, then the hourly forecast takes over. */
const READING_MS = 45 * 60 * 1000

const ICON_DP = 136   // the loading screen's icon (.loading-cycle-host)
const ART_PAD_DP = 12 // room around it for what an icon draws outside its box

export function heroIcon(code, current) {
  return getWeatherInfo(code, !current.is_day, current.severe_storm).icon
}

function hourKey(ms, timezone) {
  const local = new Date(ms).toLocaleString('sv-SE', timezone ? { timeZone: timezone } : {})
  return `${local.slice(0, 10)}T${local.slice(11, 13)}:00`
}

/** [{ from, icon, sky }], soonest first; `sky` is the sky's class. Hours alike are joined. */
export function planSlots({ weather, liveCode, updated }) {
  const { current, hourly, timezone } = weather
  const slots = [{ from: updated, icon: heroIcon(liveCode, current), sky: skyClass(liveCode, current.is_day) }]
  const first = hourly?.time?.indexOf(hourKey(updated, timezone)) ?? -1
  if (first < 0) return slots
  const hourStart = Math.floor(updated / HOUR_MS) * HOUR_MS
  for (let n = 1; n < PLAN_HOURS; n++) {
    const code = hourly.weather_code?.[first + n]
    const from = hourStart + n * HOUR_MS
    if (code == null || from < updated + READING_MS) continue
    const isDay = hourly.is_day?.[first + n] !== 0
    const next = { from, icon: getWeatherInfo(code, !isDay).icon, sky: skyClass(code, isDay) }
    const last = slots[slots.length - 1]
    if (last.icon !== next.icon || last.sky !== next.sky) slots.push(next)
  }
  return slots
}

export const planUntil = (updated) => updated + PLAN_HOURS * HOUR_MS

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}

const readPlan = () => readJSON(PLAN_KEY)

const planIsFor = (plan, place) => !!plan?.at && samePlace({ latitude: plan.at[0], longitude: plan.at[1] }, place)

function writePlan(plan) {
  try {
    if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan))
    else localStorage.removeItem(PLAN_KEY)
  } catch { /* not kept: the next launch opens in the last one that was */ }
  window.alekBootLook?.()
}

const LINE = /Line$/
const iconId = (art) => art.replace(LINE, '')

/** What an icon is saved as. Each icon style has its own, so one never stands in for the other. */
export const artName = (id, set = getIconSet()) => (set === 'line' ? `${id}Line` : id)

/** Puts the saved plan in the icon style in use. Returns the ids of the icons it needs. */
export function restyleBootPlan() {
  const plan = readPlan()
  if (!plan?.slots?.length) return []
  const slots = plan.slots.map((s) => ({ ...s, icon: artName(iconId(s.icon)) }))
  if (slots.some((s, i) => s.icon !== plan.slots[i].icon)) writePlan({ ...plan, slots })
  return [...new Set(slots.map((s) => iconId(s.icon)))]
}

/** `slots` name their icons as saved (artName). */
export function saveBootPlan({ place, slots, until }) {
  writePlan({ at: [place.latitude, place.longitude], name: placeName(place), slots, until })
}

/**
 * Drops a saved look that isn't `place`'s, the place the app opens to: the launch screen is
 * then the logo over that place's name. Returns whether it changed anything.
 */
export function keepBootPlanFor(place) {
  const plan = readPlan()
  if (place ? planIsFor(plan, place) : !plan) return false
  writePlan(place ? { at: [place.latitude, place.longitude], name: placeName(place), slots: [], until: 0 } : null)
  return true
}

/** At startup, once the opening place is known for sure. */
export function settleBootPlace(place) {
  try { localStorage.removeItem(OLD_SKY_KEY) } catch { /* storage off */ }
  if (keepBootPlanFor(place)) window.alekBootPaint?.()
}

/** The icon id on the launch screen, or null while it's the logo. */
export const launchIcon = () => iconId(document.documentElement.dataset.bootNow ?? '') || null

// What an icon takes from the stylesheet, written into the copy, which is drawn without one.
const FROZEN = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'opacity', 'stop-color', 'stop-opacity', 'color', 'filter',
]
// Where its parts sit when still ("At rest" in 05-current.css).
const POSED = ['translate', 'scale', 'transform-box', 'transform-origin']

/** An icon's viewBox with the room around it that its picture has. */
export function viewBoxWithPad(svg) {
  const { x, y, width, height } = svg.viewBox.baseVal
  const pad = (width * ART_PAD_DP) / ICON_DP
  return { x: x - pad, y: y - pad, width: width + 2 * pad, height: height + 2 * pad }
}

/**
 * A standalone copy of an icon on the page, as SVG source. With `only`, just those of its
 * shapes, and the groups they're in unposed, as those move; the elements in `solid` are drawn at
 * full opacity.
 */
export function freezeIcon(svg, px, { only = null, solid = null } = {}) {
  const copy = svg.cloneNode(true)
  const from = [svg, ...svg.querySelectorAll('*')]
  const to = [copy, ...copy.querySelectorAll('*')]
  from.forEach((el, i) => {
    const css = getComputedStyle(el)
    const own = to[i].getAttribute('style')
    const posed = i > 0 && (!only || !el.children.length)
    to[i].setAttribute('style', [own, ...(posed ? [...FROZEN, ...POSED] : FROZEN).map((p) => `${p}:${css.getPropertyValue(p)}`)].filter(Boolean).join(';'))
    if (solid?.has(el)) to[i].style.opacity = '1'
  })
  if (only) from.forEach((el, i) => { if (!el.children.length && !el.closest('defs') && !only.has(el)) to[i].remove() })
  const view = viewBoxWithPad(svg)
  copy.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`)
  copy.setAttribute('width', px)
  copy.setAttribute('height', px)
  copy.style.width = copy.style.height = `${px}px`
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  return new XMLSerializer().serializeToString(copy)
}

export const artPx = () => Math.round((ICON_DP + 2 * ART_PAD_DP) * Math.min(window.devicePixelRatio || 1, 3.5))

async function drawIcon(source, px) {
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  canvas.getContext('2d').drawImage(img, 0, 0, px, px)
  // Encoded off the main thread: toDataURL holds the page up for each one.
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/webp', 0.92))
  return new Promise((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result)
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(blob)
  })
}

const DRAWING = 9 // up by one when the icons or their motion change, so saved ones are drawn again

/** How saved art is drawn. Anything drawn another way, or by another version, is done again. */
export const artKey = ({ effects, dark, motion }) => [
  APP_VERSION, DRAWING, artPx(), effects ? 'sky' : 'plain', dark ? 'dark' : 'light', motion ? 'moving' : 'still',
].join('|')

/** The APK's launch screen can move its icon (BootMotion.kt); a browser's is a still picture. */
export const bootCanMove = () => !!window.AndroidBoot?.motion

/**
 * What's saved already for `key`: the icons' names, those whose motion is saved too, and the
 * skies' gradients by class.
 */
export function savedArt(key) {
  const art = readJSON(ART_KEY)
  return art?.key === key ? { moving: [], ...art } : { key, icons: [], moving: [], skies: {} }
}

/**
 * Saves icons and skies for the launch screen, `frozen` being { name: SVG source } and `skies`
 * { class: gradient }. Call before saving the plan that uses them.
 */
export async function saveBootArt(key, frozen, skies) {
  const px = artPx()
  const drawn = {}
  for (const [name, source] of Object.entries(frozen)) drawn[name] = await drawIcon(source, px)
  const before = savedArt(key)
  let icons = [...new Set([...before.icons, ...Object.keys(drawn)])]
  if (window.AndroidBoot?.icon) {
    for (const [name, url] of Object.entries(drawn)) window.AndroidBoot.icon(name, url.slice(url.indexOf(',') + 1))
  } else if (Object.keys(drawn).length) {
    // In a browser they share localStorage with the forecasts, so only one style is kept.
    const line = LINE.test(Object.keys(drawn)[0])
    const kept = Object.entries(before.icons.length ? readJSON(ICONS_KEY) ?? {} : {}).filter(([name]) => LINE.test(name) === line)
    const all = { ...Object.fromEntries(kept), ...drawn }
    localStorage.setItem(ICONS_KEY, JSON.stringify(all))
    icons = Object.keys(all)
  }
  // An icon drawn again has lost its motion until saveBootMotion.
  const moving = before.moving.filter((name) => !(name in drawn))
  localStorage.setItem(ART_KEY, JSON.stringify({ key, icons, moving, skies: { ...before.skies, ...skies } }))
}

/** Saves how the icon `name` moves (bootMotion.js), after its picture; null when it doesn't. */
export function saveBootMotion(key, name, motion) {
  const art = savedArt(key)
  if (!art.icons.includes(name)) return
  if (motion) window.AndroidBoot.motion(name, JSON.stringify(motion))
  localStorage.setItem(ART_KEY, JSON.stringify({ ...art, moving: [...new Set([...art.moving, name])] }))
}
