// The weather the launch screen opens in. A cold start has nothing but what was saved last
// time, so after each forecast the app saves the next day's hours for the place it opens to:
// each hour's icon and sky. public/boot-sky.js and the APK's BootLook.kt pick the hour the
// launch falls in, so a morning launch isn't dressed in last night's moon.
import { skyClass } from '../app/sky'
import { placeName } from './location'
import { samePlace } from './notifications'
import { getWeatherInfo } from './weatherCodes'

const PLAN_KEY = 'alek-weather-boot'
const ICONS_KEY = 'alek-weather-boot-icons'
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

function readPlan() {
  try { return JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null') } catch { return null }
}

const planIsFor = (plan, place) => !!plan?.at && samePlace({ latitude: plan.at[0], longitude: plan.at[1] }, place)

function writePlan(plan) {
  try {
    if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan))
    else localStorage.removeItem(PLAN_KEY)
  } catch { /* not kept: the next launch opens in the last one that was */ }
  window.alekBootLook?.()
}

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
export const launchIcon = () => document.documentElement.dataset.bootNow || null

// What an icon takes from the stylesheet, written into the copy, which is drawn without one.
const FROZEN = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'opacity', 'stop-color', 'stop-opacity', 'color', 'filter',
]

/** A standalone copy of an icon on the page, as SVG source. */
export function freezeIcon(svg, px) {
  const copy = svg.cloneNode(true)
  const from = [svg, ...svg.querySelectorAll('*')]
  const to = [copy, ...copy.querySelectorAll('*')]
  from.forEach((el, i) => {
    const css = getComputedStyle(el)
    const own = to[i].getAttribute('style')
    to[i].setAttribute('style', [own, ...FROZEN.map((p) => `${p}:${css.getPropertyValue(p)}`)].filter(Boolean).join(';'))
  })
  const { x, y, width, height } = svg.viewBox.baseVal
  const pad = (width * ART_PAD_DP) / ICON_DP
  copy.setAttribute('viewBox', `${x - pad} ${y - pad} ${width + 2 * pad} ${height + 2 * pad}`)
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
  return canvas.toDataURL('image/webp', 0.92)
}

/** Saves the icons a plan needs, `frozen` being { id: SVG source }. Call before saving the plan. */
export async function saveBootIcons(frozen, px) {
  const art = {}
  for (const [id, source] of Object.entries(frozen)) art[id] = await drawIcon(source, px)
  if (window.AndroidBoot?.icon) {
    for (const [id, url] of Object.entries(art)) window.AndroidBoot.icon(id, url.slice(url.indexOf(',') + 1))
    return
  }
  localStorage.setItem(ICONS_KEY, JSON.stringify(art))
}
