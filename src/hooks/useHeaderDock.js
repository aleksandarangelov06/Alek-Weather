import { useEffect, useRef, useState } from 'react'
import { iconHolder } from '../utils/unseenMotion'

// The phone styles' current reading flying up into the header as the forecast scrolls:
// the hero temperature and icon shrink onto a pill in the header, and land there. They rise
// exactly as fast as the page, so they never overtake the cards above them.
//
// The flight is a set of scroll-linked animations, so the browser moves the copy in the same
// step as the page. Moved by a scroll listener instead, it trails the page by a frame or more.
// Browsers without scroll-linked animations get the same ones, set from a listener.

// How far above the header the hero starts its flight, in px.
const DOCK_LEAD_PX = 16
// The path is a curve: this many straight steps keep it within a fraction of a pixel.
const STEPS = 40
// The copies swap this close to either end of the flight, as a share of it. Not at the very
// ends: an animation also holds those before it starts and after it's over.
const SWAP = 0.002
// The glass arrives around the reading as it closes in: from this far below its landing
// spot to this far, in px.
const GLASS_FAR_PX = 48
const GLASS_NEAR_PX = 6
// With reduced motion nothing flies, and the glass arrives over this part of the way instead.
const CALM_GLASS = [0.55, 0.95]
// The alert or storm button beside the reading comes in over this much scroll after the
// landing: the icon crosses its place on the way.
const TAIL_PX = 24
const FALLBACK_MS = 1000
const TOUCH_OVER_MS = 300

const linkable = () => 'ScrollTimeline' in window && 'rangeStart' in Animation.prototype
const clamp01 = (n) => Math.min(1, Math.max(0, n))

/**
 * `placeInHeader` turns it on, and `headerRef` is the header it
 * docks under. Hand `setHeroTemp` to the hero's temperature as its ref, and the rest to
 * the header's parts: the pill (`now`), the copy that flies (`fly`), and the one that takes
 * over once it has landed (`rest`), which is never scaled and so stays sharp.
 */
export function useHeaderDock({ placeInHeader, headerRef }) {
  const [heroTemp, setHeroTemp] = useState(null)
  const nowRef = useRef(null)
  const nowSpaceRef = useRef(null)
  const flyRef = useRef(null)
  const flyIconRef = useRef(null)
  const flyTempRef = useRef(null)
  const flyUnitRef = useRef(null)
  const restRef = useRef(null)
  const restIconRef = useRef(null)
  const restTempRef = useRef(null)

  // Hides the place's name once the page has moved. Set straight on the header: as state it
  // would redraw the whole app just as the reading takes off.
  useEffect(() => {
    const header = headerRef.current
    if (!placeInHeader || !header) return
    const onScroll = () => header.toggleAttribute('data-scrolled', window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      header.removeAttribute('data-scrolled')
    }
  }, [placeInHeader, headerRef])

  useEffect(() => {
    const pill = nowRef.current
    const space = nowSpaceRef.current
    const fly = flyRef.current
    const flyIcon = flyIconRef.current
    const flyTemp = flyTempRef.current
    const flyUnit = flyUnitRef.current
    const rest = restRef.current
    const restIcon = restIconRef.current
    const restTemp = restTempRef.current
    if (!placeInHeader || !heroTemp) return
    if (!pill || !fly || !flyIcon || !flyTemp || !rest || !restIcon || !restTemp) return
    // The hero's icon sits beside the temperature, not with it: look in the whole hero.
    const heroIcon = (heroTemp.closest('.current-hero, .current-card') ?? heroTemp.parentElement)?.querySelector('.current-icon')
    const heroUnit = heroTemp.querySelector('.current-temp-unit')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const range = document.createRange()
    let timeline = linkable() ? new ScrollTimeline({ source: document.scrollingElement, axis: 'block' }) : null

    // The scroll positions the flight starts and lands at.
    let from = 0
    let to = 1
    // The part of the flight the glass arrives over.
    let glass = CALM_GLASS
    // Each animation with the scroll positions it runs between.
    let running = []
    let stale = []
    let lastPath = ''
    let lastTail = null
    let lastLook = ''
    let coded = false
    let heroInk = ''
    let pillInk = ''
    let lastInk = null
    let docked = null
    let lastP = 0
    let raf = 0
    // The icon is there three times over and shows once: the other two hold still.
    const [heroShows, flyShows, restShows] = [heroIcon, flyIcon, restIcon].map(iconHolder)
    // Each goes again a little before its turn. The flight starts with a finger down, so then
    // its copy has to be ready: `touching` is true from there until just after it lifts.
    let touching = false
    let lifted = 0
    const holdUnseen = (p) => {
      heroShows(p < 0.1)
      flyShows(!reduce && (touching || (p > 0 && p < 1)))
      restShows(p > (reduce ? 0 : 0.9))
    }

    const along = (a, b) => clamp01((window.scrollY - a) / (b - a))
    const progress = () => along(from, to)

    // The copies wear the hero's own look (ink, glow, spacing), so the hand-off between them
    // is invisible. Spacing goes over in em, so it shrinks on the way up.
    const copyLook = (cs, size) => {
      const ls = cs.letterSpacing === 'normal' ? '' : `${parseFloat(cs.letterSpacing) / size}em`
      const pillLook = getComputedStyle(fly)
      // A color-coded reading carries its ink all the way. Otherwise the copy leaves in the
      // hero's ink and takes on the pill's as the glass arrives: the hero's white would
      // vanish on iOS's white glass pill, and the pill's slate would look grey over the sky.
      coded = !!heroTemp.style.color
      heroInk = cs.color
      pillInk = pillLook.color
      const look = [cs.fontFamily, cs.fontWeight, size, ls, cs.textShadow, coded, heroInk, pillInk].join('|')
      if (look === lastLook) return
      lastLook = look
      lastInk = null
      // The glow is in px and the flying copy is scaled up to the hero's size: shrink it to match.
      const k = size / (parseFloat(pillLook.fontSize) || size)
      const glow = cs.textShadow === 'none' ? '' : cs.textShadow.replace(/(-?[\d.]+)px/g, (_, n) => `${n / k}px`)
      for (const el of [flyTemp, restTemp, space]) {
        if (!el) continue
        el.style.fontFamily = cs.fontFamily
        el.style.fontWeight = cs.fontWeight
        el.style.letterSpacing = ls
        if (el === space) continue
        el.style.textShadow = glow
        el.style.color = coded ? heroInk : ''
      }
    }

    const animate = (el, frames, a, b) => {
      if (timeline) {
        try {
          return el.animate(frames, { timeline, rangeStart: `${a}px`, rangeEnd: `${b}px`, fill: 'both' })
        } catch {
          timeline = null
        }
      }
      const anim = el.animate(frames, { duration: FALLBACK_MS, fill: 'both' })
      anim.pause()
      anim.currentTime = along(a, b) * FALLBACK_MS
      return anim
    }

    // Finds where the hero is and where it lands, and sets the flight up between the two.
    const sync = () => {
      const cs = getComputedStyle(heroTemp)
      const size = parseFloat(cs.fontSize) || 1
      copyLook(cs, size)

      const y = window.scrollY
      const hero = heroTemp.getBoundingClientRect()
      if (!hero.height) return
      const headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 0
      const room = hero.top + y - headerBottom
      // Less than the full lead when the hero rests closer to the header than that, so the
      // reading never starts its flight before any scroll.
      const lead = Math.max(1, Math.min(DOCK_LEAD_PX, room))
      const start = Math.max(0, room - lead)

      // Landing spots come from the copy at rest: it's laid out the same and never moves.
      range.selectNodeContents(heroTemp)
      const text = range.getBoundingClientRect()
      const spot = restTemp.getBoundingClientRect()
      const small = parseFloat(getComputedStyle(restTemp).fontSize) || 1
      const temp = {
        x: text.left - spot.left,
        y: text.top + text.height / 2 + y - (spot.top + spot.height / 2),
        k: size / small,
      }
      // It lands where the page itself brings the temperature level with the pill.
      const end = Math.max(start + 1, temp.y)

      // The icon: centre onto centre, the glyph's own size onto the pill's. Its size is read
      // from the style, since a turning sun's box grows and shrinks as it goes round.
      const glyph = heroIcon?.firstElementChild
      let icon = null
      if (glyph) {
        const g = glyph.getBoundingClientRect()
        const at = restIcon.getBoundingClientRect()
        icon = {
          x: g.left + g.width / 2 - (at.left + at.width / 2),
          y: g.top + g.height / 2 + y - (at.top + at.height / 2),
          k: (parseFloat(getComputedStyle(glyph).height) || g.height) / (at.height || 1),
        }
      }

      // Small and raised beside the hero, full size and level in the pill: the unit leaves
      // from the hero's offsets, taken here in the flying copy's own scale.
      let sign = null
      if (heroUnit && flyUnit) {
        const us = getComputedStyle(heroUnit)
        const pillShare = parseFloat(getComputedStyle(flyUnit).fontSize) / small
        sign = {
          x: (parseFloat(us.marginLeft) || 0) / temp.k,
          y: (parseFloat(us.top) || 0) / temp.k,
          k: parseFloat(us.fontSize) / size / (pillShare || 1),
        }
      }

      const path = [start, end, ...[temp, icon, sign].flatMap((o) => (o ? [o.x, o.y, o.k * 100] : ['-']))]
        .map((n) => (typeof n === 'number' ? n.toFixed(1) : n)).join(' ')
      const tail = pill.querySelector('.header-now-tail')
      if (path === lastPath && tail === lastTail) return
      lastPath = path
      lastTail = tail
      from = start
      to = end
      const near = (px) => clamp01(1 - px / (end - start))
      glass = reduce ? CALM_GLASS : [near(GLASS_FAR_PX), near(GLASS_NEAR_PX)]

      // `pinned` parts rise with the page and only shrink and slide across on the way. What
      // the icon sits above or below the temperature by evens out as they go.
      const flight = (o, pinned) => Array.from({ length: STEPS + 1 }, (_, i) => {
        const p = i / STEPS
        const e = p * p * (3 - 2 * p)
        const dy = pinned ? (end - start) * (1 - p) + (o.y - end) * (1 - e) : o.y * (1 - e)
        return { offset: p, transform: `translate(${o.x * (1 - e)}px, ${dy}px) scale(${o.k + (1 - o.k) * e})` }
      })

      stale.forEach(({ anim }) => anim.cancel())
      stale = running
      running = []
      const run = (el, frames, a = from, b = to) => { if (el) running.push({ anim: animate(el, frames, a, b), a, b }) }
      if (reduce) {
        // No flight: a soft fade from the hero to the copy waiting in the pill.
        const fade = (a, b) => [{ offset: 0, opacity: a }, { offset: 0.08, opacity: b }, { offset: 1, opacity: b }]
        run(heroTemp, fade(1, 0))
        run(heroIcon, fade(1, 0))
        run(rest, fade(0, 1))
      } else {
        // Clean swaps, not cross-fades: two copies half-visible at once would both show.
        const leave = [{ offset: 0, opacity: 1, easing: 'step-end' }, { offset: SWAP, opacity: 0 }, { offset: 1, opacity: 0 }]
        run(heroTemp, leave)
        run(heroIcon, leave)
        run(fly, [
          { offset: 0, opacity: 0, easing: 'step-end' },
          { offset: SWAP, opacity: 1, easing: 'step-end' },
          { offset: 1 - SWAP, opacity: 0 },
          { offset: 1, opacity: 0 },
        ])
        run(rest, [{ offset: 0, opacity: 0, easing: 'step-end' }, { offset: 1 - SWAP, opacity: 1 }, { offset: 1, opacity: 1 }])
        run(flyTemp, flight(temp, true))
        if (icon) run(flyIcon, flight(icon, true))
        if (sign) run(flyUnit, flight(sign, false))
      }
      run(pill, [[0, 0], [glass[0], 0], [glass[1], 1], [1, 1]].map(([offset, shown]) => (
        reduce ? { offset, opacity: shown } : { offset, opacity: shown, scale: String(0.9 + 0.1 * shown) }
      )))
      if (!reduce) run(tail, [{ opacity: 0 }, { opacity: 1 }], to, to + TAIL_PX)
      // A new scroll-linked animation shows from the next frame: the old ones hold until then.
      const old = stale
      running[0].anim.ready.then(() => old.forEach(({ anim }) => anim.cancel()), () => {})
    }

    // What an animation can't carry: the ink, and whether the pill can be tapped.
    const apply = () => {
      raf = 0
      let p = progress()
      // Taking off: the hero may have changed with a new reading since the last flight.
      if (lastP <= 0 && p > 0) {
        sync()
        p = progress()
      }
      lastP = p
      holdUnseen(p)
      if (!timeline) for (const { anim, a, b } of running) anim.currentTime = along(a, b) * FALLBACK_MS

      if (!coded && heroInk !== pillInk) {
        // In tenths, so the text is only redrawn a few times on the way.
        const share = Math.round(clamp01((p - glass[0]) / (glass[1] - glass[0] || 1)) * 10) * 10
        const ink = share >= 100 ? '' : `color-mix(in srgb, ${pillInk} ${share}%, ${heroInk})`
        if (ink !== lastInk) {
          (reduce ? restTemp : flyTemp).style.color = ink
          lastInk = ink
        }
      }

      const nowIn = p > (glass[0] + glass[1]) / 2
      if (nowIn !== docked) {
        docked = nowIn
        pill.classList.toggle('header-now--docked', nowIn)
        pill.inert = !nowIn
      }
    }

    const onScroll = () => { if (!raf) raf = requestAnimationFrame(apply) }
    const resync = () => { sync(); onScroll() }
    // A finger down comes a few frames before the scroll. Once docked it may be a press on
    // the pill, which dips the very copy the landing spot is read from.
    const onTouch = () => {
      clearTimeout(lifted)
      touching = true
      holdUnseen(progress())
      if (progress() < 1) resync()
    }
    const onLift = () => {
      clearTimeout(lifted)
      lifted = setTimeout(() => { touching = false; onScroll() }, TOUCH_OVER_MS)
    }
    // The page was sliding in, or held down by a pull to refresh, and has now settled.
    const onSettled = (e) => { if (e.target !== heroTemp && e.target.contains?.(heroTemp)) resync() }

    sync()
    apply()
    const ro = new ResizeObserver(resync)
    for (const el of [heroTemp, heroIcon, heroTemp.closest('.app-grid'), headerRef.current, rest]) {
      if (el) ro.observe(el, { box: 'border-box' })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', resync)
    document.addEventListener('touchstart', onTouch, { passive: true })
    document.addEventListener('touchend', onLift, { passive: true })
    document.addEventListener('touchcancel', onLift, { passive: true })
    // An icon that has just started, or changed with the weather, may be one to hold.
    const icons = [heroIcon, flyIcon, restIcon]
    for (const el of icons) el?.addEventListener('animationstart', onScroll)
    document.addEventListener('transitionend', onSettled)
    document.addEventListener('animationend', onSettled)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', resync)
      clearTimeout(lifted)
      document.removeEventListener('touchstart', onTouch)
      document.removeEventListener('touchend', onLift)
      document.removeEventListener('touchcancel', onLift)
      for (const el of icons) el?.removeEventListener('animationstart', onScroll)
      document.removeEventListener('transitionend', onSettled)
      document.removeEventListener('animationend', onSettled)
      for (const shows of [heroShows, flyShows, restShows]) shows(true)
      for (const { anim } of [...stale, ...running]) anim.cancel()
      flyTemp.style.color = ''
      restTemp.style.color = ''
      pill.classList.remove('header-now--docked')
      pill.inert = true
    }
  }, [placeInHeader, heroTemp, headerRef])

  return { setHeroTemp, nowRef, nowSpaceRef, flyRef, flyIconRef, flyTempRef, flyUnitRef, restRef, restIconRef, restTempRef }
}
