// What the big weather icon does when it's tapped: a sun spins its rays, a cloud is pushed
// aside and drifts back, rain comes down harder for a moment, a storm strikes, a moon rocks,
// snow shakes loose, fog slides apart. These run on top of the icon's own motion
// (05-current.css), so it carries on underneath.

import { haptic } from './haptics'
import { POUR } from './spring'

const PUSH_MS = 130
const SURGE_MS = 800
const SURGE_RATE = 1.7
const EXTRA_FALL_MS = 460
const EXTRA_FLAKE_MS = 1300
// Where extra flakes come from: the width of the cloud's underside, in the icon's 32 units.
const FLAKES_FROM = 8.5
const FLAKES_TO = 23.5
const PUSH_EASE = 'cubic-bezier(0.2, 0.7, 0.3, 1)'

/** The reactions an icon has, from its id. Empty for one it doesn't know. */
export function tapMoves(id) {
  if (id === 'storm' || id === 'stormStrong') return ['strike', 'surge']
  if (id === 'sun' || id === 'snowflake') return ['spin']
  if (id === 'moon' || id === 'therm') return ['rock']
  if (id === 'snow' || id === 'snowLight' || id === 'snowHeavy' || id === 'blizzard' || id === 'mix') return ['shake', 'surge']
  if (id === 'sleet' || id === 'hail') return ['push', 'surge']
  if (id === 'fog' || id === 'haze' || id === 'hazeNight' || id === 'wind') return ['part']
  if (id === 'sunCloud' || id === 'sunSmall') return ['spin', 'push']
  if (id === 'moonRain') return ['push', 'pour', 'surge']
  if (id === 'cloud' || id === 'moonCloud') return ['push']
  if (id === 'sunRain') return ['spin', 'pour', 'surge']
  if (id === 'rain' || id === 'rainLight' || id === 'rainHeavy' || id === 'rainSteady' || id === 'freezing' || id === 'drizzle') return ['pour', 'surge']
  return []
}

const all = (svg, selector) => [...svg.querySelectorAll(selector)]

// Quick taps add up, each push smaller than the one before, so a cloud never leaves its place.
const pushes = new WeakMap()

/** Pushes a part `x`, `y` (in the icon's 32 units) and lets it spring back. */
function push(el, x, y, delay = 0) {
  const running = pushes.get(el) ?? 0
  pushes.set(el, running + 1)
  const by = 1 / (running + 1)
  const duration = PUSH_MS + POUR.ms
  const anim = el.animate([
    { translate: '0px 0px', easing: PUSH_EASE },
    { translate: `${x * by}px ${y * by}px`, offset: PUSH_MS / duration, easing: POUR.easing },
    { translate: '0px 0px' },
  ], { duration, delay, composite: 'add' })
  anim.onfinish = anim.oncancel = () => pushes.set(el, pushes.get(el) - 1)
}

// Added to the slow turn they're always making, and to any spin still going.
function spin(svg) {
  for (const rays of all(svg, '.wi-part--rays, .weather-icon--snowflake .wi-part--body')) {
    rays.animate([
      { rotate: '0deg', easing: 'cubic-bezier(0.25, 0.6, 0.3, 1)' },
      { rotate: '366deg', offset: 0.78, easing: 'ease-in-out' },
      { rotate: '360deg' },
    ], { duration: 1100, composite: 'add' })
  }
  // The outline sun behind a cloud has only a few rays, which can't go round: they reach out.
  for (const ray of all(svg, '.wi-part--glints > path')) {
    const [x, y, toX, toY] = ray.getAttribute('d').match(/-?[\d.]+/g).map(Number)
    const long = Math.hypot(toX - x, toY - y) || 1
    push(ray, ((toX - x) / long) * 1.5, ((toY - y) / long) * 1.5)
  }
}

// Tips over once and springs back upright.
function rock(svg, away, degrees) {
  const duration = PUSH_MS + POUR.ms
  for (const body of all(svg, '.wi-part--body')) {
    body.animate([
      { rotate: '0deg', easing: PUSH_EASE },
      { rotate: `${away * degrees}deg`, offset: PUSH_MS / duration, easing: POUR.easing },
      { rotate: '0deg' },
    ], { duration, composite: 'add' })
  }
}

const between = (from, to) => from + Math.random() * (to - from)

// However fast the taps, there are never more extras than three for each one always falling.
const extras = (group) => all(group, ':scope > [data-extra]').length

const spots = new WeakMap()

/** How far along the cloud (0 to 1) the next extra falls: never near the last few, however fast the taps. */
function nextSpot(svg) {
  const spot = ((spots.get(svg) ?? Math.random()) + 0.618) % 1
  spots.set(svg, spot)
  return spot
}

/** The cloud gives a quick shake and more flakes come loose from it. */
function shake(svg) {
  for (const part of all(svg, '.wi-part--body, .wi-part--puff')) {
    part.animate(
      [0, 1.3, -1, 0.5, 0].map(x => ({ translate: `${x}px 0px`, easing: 'ease-in-out' })),
      { duration: 360, composite: 'add' },
    )
  }
  const group = svg.querySelector('.wi-part--caps')
  if (!group) return
  const flakes = all(group, '.wi-mote:not([data-extra])')
  const name = getComputedStyle(group).getPropertyValue('--wi-flake').trim() || 'wi-flake'
  const count = Math.min(flakes.length, 3 * flakes.length - extras(group))
  for (let i = 0; i < count; i++) {
    const flake = flakes[i % flakes.length]
    const box = flake.getBBox()
    const x = FLAKES_FROM + nextSpot(svg) * (FLAKES_TO - FLAKES_FROM)
    const extra = flake.cloneNode(true)
    extra.style.translate = `${x - box.x - box.width / 2}px ${between(-1, 1)}px`
    extra.style.scale = between(0.6, 0.95)
    if (extra.firstElementChild) extra.firstElementChild.style.animationDelay = `${between(-6, 0)}s`
    dropOnce(group, extra, name, EXTRA_FLAKE_MS * between(0.85, 1.3), i * (600 / flakes.length) + between(0, 200))
  }
}

function strike(svg) {
  all(svg, '.wi-part--bolt').forEach((bolt, i) => {
    bolt.animate([
      { transform: 'none', opacity: 1 },
      { transform: 'scale(1.16)', opacity: 1, offset: 0.1 },
      { transform: 'scale(1)', opacity: 0.25, offset: 0.3 },
      { transform: 'scale(1.1)', opacity: 1, offset: 0.45 },
      { transform: 'none', opacity: 1 },
    ], { duration: 560, delay: i * 110 })
  })
  for (const glow of all(svg, '.wi-part--glow')) {
    glow.animate([
      { opacity: 0 }, { opacity: 0.85, offset: 0.1 }, { opacity: 0.15, offset: 0.3 },
      { opacity: 0.7, offset: 0.45 }, { opacity: 0 },
    ], { duration: 560 })
  }
  // The lit cloud lies over the plain one, so they have to dip together.
  for (const part of all(svg, '.wi-part--body, .wi-part--mist, .wi-part--glow, .wi-part--hang')) push(part, 0, 1.5)
}

const surges = new WeakMap()

/** The drops or flakes already falling speed up for a moment. */
function surge(svg) {
  const falling = all(svg, ':is(.wi-part--drops, .wi-part--pools, .wi-part--splashes, .wi-part--caps, .wi-part--pellets) .wi-mote:not([data-extra]), .wi-mote:not([data-extra]) :is(.wi-part--ice, .wi-part--shard)')
    .flatMap(drop => drop.getAnimations().filter(a => a.animationName))
  const rate = (r) => falling.forEach(a => a.updatePlaybackRate(r))
  clearTimeout(surges.get(svg))
  rate(SURGE_RATE)
  surges.set(svg, setTimeout(() => rate(1), SURGE_MS))
}

/** Adds `extra`, a copy of something falling, for one fall after `delay`. */
function dropOnce(group, extra, name, ms, delay) {
  extra.dataset.extra = ''
  extra.style.opacity = 0 // until its turn: the fall sets its own
  extra.style.animation = `${name} ${ms}ms linear ${delay}ms 1`
  group.append(extra)
  setTimeout(() => extra.remove(), delay + ms + 50)
}

/** More drops, once each, spread between the ones that are always falling. */
function pour(svg) {
  const group = svg.querySelector('.wi-part--drops')
  if (!group) return
  const drops = all(group, '.wi-mote:not([data-extra])').map((el) => {
    const [, x, y, rest] = /translate\((\S+) (\S+)\)(.*)/.exec(el.firstElementChild.getAttribute('transform'))
    return { el, x: +x, y: +y, rest, rise: getComputedStyle(el).getPropertyValue('--wi-rise') || '-7.4px' }
  }).sort((a, b) => a.x - b.x)
  const from = drops[0].x
  const width = drops.at(-1).x - from
  const count = Math.min(2 * (drops.length - 1), 3 * drops.length - extras(group))
  for (let i = 0; i < count; i++) {
    const drop = drops[i % drops.length]
    const extra = drop.el.cloneNode(true)
    const x = from + nextSpot(svg) * width
    extra.firstElementChild.setAttribute('transform', `translate(${x} ${drop.y + between(-0.8, 0.8)})${drop.rest} scale(${between(0.8, 1.1)})`)
    extra.style.setProperty('--wi-rise', drop.rise)
    const ms = EXTRA_FALL_MS * between(0.9, 1.2)
    const delay = (i / count) * 440 + between(0, 60)
    const ice = extra.querySelector('.wi-part--ice')
    if (ice) ice.style.animation = `wi-freeze ${ms}ms linear ${delay}ms 1 both`
    dropOnce(group, extra, ice ? 'wi-drop-ice' : 'wi-drop', ms, delay)
  }
  all(svg, '.wi-part--body').forEach(cloud => push(cloud, 0, 1))
}

/** Plays the reaction of the icon `id` in `host`, tapped at `clientX`. */
export function tapIcon(host, id, clientX) {
  const moves = tapMoves(id)
  const svg = host.querySelector('svg')
  if (!moves.length || !svg) return
  haptic(moves.includes('strike') ? 'heavy' : 'tap')
  if (host.closest('[data-icon-motion="off"]') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  if (moves.includes('spin')) spin(svg)
  if (moves.includes('strike')) strike(svg)
  if (moves.includes('pour')) pour(svg)
  if (moves.includes('surge')) surge(svg)
  if (moves.includes('shake')) shake(svg)
  if (moves.includes('part')) all(svg, '.wi-part--bars .wi-mote').forEach((bar, i) => push(bar, i ? 4 : -4, 0))
  // Away from the finger.
  const box = host.getBoundingClientRect()
  const away = clientX > box.left + box.width / 2 ? -1 : 1
  if (moves.includes('rock')) rock(svg, away, id === 'moon' ? 18 : 12)
  if (moves.includes('push')) {
    // The puff behind goes less far and a little later.
    all(svg, '.wi-part--body').forEach(part => push(part, away * 3, 0))
    all(svg, '.wi-part--puff').forEach(part => push(part, away * 1.6, 0, 50))
  }
}

/** The same for a click anywhere: plays the weather icon under it, if there is one. */
export function tapIconUnder({ target, clientX }) {
  const host = target.closest?.('.weather-icon')?.parentElement
  if (!host) return
  // The first is the one showing; one that's leaving lies over it (ChangingIcon).
  const id = /weather-icon--(\w+)/.exec(host.querySelector('.weather-icon').getAttribute('class'))?.[1]
  tapIcon(host, id, clientX)
}
