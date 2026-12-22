import { useCallback, useEffect, useRef, useState } from 'react'

// The phone styles' current reading flying up into the header as the forecast scrolls:
// the hero temperature and icon shrink onto a pill in the header, and land there.

// How far above the header the hero starts its flight, in px.
const DOCK_LEAD_PX = 140

/**
 * `placeInHeader` turns it on, `reordering` pauses it, and `headerRef` is the header it
 * docks under. Hand `setHeroTemp` to the hero's temperature as its ref, and the rest to
 * the header pill's parts.
 */
export function useHeaderDock({ placeInHeader, reordering, headerRef }) {
  const heroTempRef = useRef(null)
  const [heroUp, setHeroUp] = useState(false)
  const setHeroTemp = useCallback((el) => {
    heroTempRef.current = el
    setHeroUp(!!el)
  }, [])
  const nowRef = useRef(null)
  const nowSpaceRef = useRef(null)
  const flyRef = useRef(null)
  const flyIconRef = useRef(null)
  const flyTempRef = useRef(null)
  const flyUnitRef = useRef(null)
  useEffect(() => {
    const pill = nowRef.current
    const space = nowSpaceRef.current
    const fly = flyRef.current
    const flyIcon = flyIconRef.current
    const flyTemp = flyTempRef.current
    const flyUnit = flyUnitRef.current
    const heroTemp = heroTempRef.current
    if (!placeInHeader || !heroUp || !heroTemp || !pill || !fly || !flyIcon || !flyTemp || reordering) return
    // The hero's icon sits beside the temperature, not with it: look in the whole hero.
    const heroIcon = (heroTemp.closest('.current-hero, .current-card') ?? heroTemp.parentElement)?.querySelector('.current-icon')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const range = document.createRange()
    let headerBottom = 0
    // How far the flight runs: DOCK_LEAD_PX, or less when the hero rests closer to the
    // header than that, so the reading never starts its flight before any scroll.
    let lead = DOCK_LEAD_PX
    let tempRatio = 1
    let unitFrom = 1
    let raf = 0
    let docked = null
    let lastP = -1
    let coded = false
    let heroInk = ''
    let pillInk = ''
    let lastInk = null

    const spaceUnit = space?.querySelector('.header-now-unit')
    const heroUnit = heroTemp.querySelector('.current-temp-unit')
    // The flying reading wears the hero's own look (ink, glow, spacing, where the unit
    // sits), so the hand-off between the two is invisible. Spacing and offsets go over
    // in em, so they shrink with it on the way up.
    const copyLook = () => {
      const cs = getComputedStyle(heroTemp)
      const size = parseFloat(cs.fontSize) || 1
      const ls = cs.letterSpacing === 'normal' ? '' : `${parseFloat(cs.letterSpacing) / size}em`
      for (const el of [flyTemp, space]) {
        if (!el) continue
        el.style.fontFamily = cs.fontFamily
        el.style.fontWeight = cs.fontWeight
        el.style.letterSpacing = ls
      }
      // A color-coded reading carries its ink all the way. Otherwise the copy leaves in the
      // hero's ink and takes on the pill's as the glass arrives: the hero's white would
      // vanish on iOS's white glass pill, and the pill's slate would look grey over the sky.
      coded = !!heroTemp.style.color
      heroInk = cs.color
      flyTemp.style.color = ''
      pillInk = getComputedStyle(flyTemp).color
      flyTemp.style.color = coded ? heroInk : ''
      lastInk = null
      // The glow is in px and the flying copy is scaled up to the hero's size: shrink it to match.
      const k = size / (parseFloat(getComputedStyle(flyTemp).fontSize) || size)
      flyTemp.style.textShadow = cs.textShadow === 'none'
        ? ''
        : cs.textShadow.replace(/(-?[\d.]+)px/g, (_, n) => `${n / k}px`)
      if (heroUnit) {
        const us = getComputedStyle(heroUnit)
        const uSize = parseFloat(us.fontSize) || 1
        for (const el of [flyUnit, spaceUnit]) {
          if (!el) continue
          el.style.top = `${(parseFloat(us.top) || 0) / uSize}em`
          el.style.marginLeft = `${(parseFloat(us.marginLeft) || 0) / uSize}em`
        }
      }
    }

    const measure = () => {
      headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 0
      const restTop = heroTemp.getBoundingClientRect().top + window.scrollY
      lead = Math.max(1, Math.min(DOCK_LEAD_PX, restTop - headerBottom))
      copyLook()
      const cs = getComputedStyle(heroTemp)
      tempRatio = parseFloat(cs.fontSize) / (parseFloat(getComputedStyle(flyTemp).fontSize) || 1)
      if (heroUnit && flyUnit) {
        const heroShare = parseFloat(getComputedStyle(heroUnit).fontSize) / parseFloat(cs.fontSize)
        const pillShare = parseFloat(getComputedStyle(flyUnit).fontSize) / parseFloat(getComputedStyle(flyTemp).fontSize)
        unitFrom = heroShare / (pillShare || 1)
      }
    }

    const apply = () => {
      raf = 0
      // Every read comes before any write, so a frame never forces a second layout.
      const r = heroTemp.getBoundingClientRect()
      const p = r.height === 0
        ? 0
        : Math.min(1, Math.max(0, (headerBottom + lead - r.top) / (lead + r.height / 2)))
      if (p === lastP) return
      // Taking off: the hero's ink may have changed with a new reading since the last flight.
      if (lastP <= 0 && p > 0) copyLook()
      lastP = p
      const flying = !reduce && p > 0 && p < 1
      const e = p * p * (3 - 2 * p)
      let tempT = '', unitT = '', iconT = ''
      if (flying) {
        const box = fly.getBoundingClientRect()
        range.selectNodeContents(heroTemp)
        const ht = range.getBoundingClientRect()
        const tx = box.left + flyTemp.offsetLeft
        const ty = box.top + flyTemp.offsetTop + flyTemp.offsetHeight / 2
        const ts = tempRatio + (1 - tempRatio) * e
        unitT = `scale(${unitFrom + (1 - unitFrom) * e})`
        tempT = `translate(${(ht.left - tx) * (1 - e)}px, ${(ht.top + ht.height / 2 - ty) * (1 - e)}px) scale(${ts})`

        // The icon: centre onto centre, the glyph's own size onto the pill's.
        const glyph = heroIcon?.firstElementChild
        if (glyph) {
          const hi = glyph.getBoundingClientRect()
          const ix = box.left + flyIcon.offsetLeft + flyIcon.offsetWidth / 2
          const iy = box.top + flyIcon.offsetTop + flyIcon.offsetHeight / 2
          const k = hi.height / (flyIcon.offsetHeight || 1)
          const is = k + (1 - k) * e
          iconT = `translate(${(hi.left + hi.width / 2 - ix) * (1 - e)}px, ${(hi.top + hi.height / 2 - iy) * (1 - e)}px) scale(${is})`
        }
      }

      // A clean swap, not a cross-fade: two copies half-visible at once show every
      // pixel the flying one trails the scroll by, and a 60 Hz frame trails twice as far.
      // Reduced motion keeps the soft fade: there the copy waits in the pill, clear of the hero.
      const lift = reduce ? Math.min(1, p / 0.08) : p > 0 ? 1 : 0
      heroTemp.style.opacity = String(1 - lift)
      if (heroIcon) heroIcon.style.opacity = String(1 - lift)
      fly.style.opacity = String(lift)
      // The glass arrives around the reading as it lands.
      const glass = Math.min(1, Math.max(0, (p - 0.55) / 0.4))
      pill.style.opacity = String(glass)
      if (!coded && heroInk !== pillInk) {
        const ink = glass >= 1 ? '' : `color-mix(in srgb, ${pillInk} ${Math.round(glass * 100)}%, ${heroInk})`
        if (ink !== lastInk) {
          flyTemp.style.color = ink
          lastInk = ink
        }
      }
      flyTemp.style.transform = tempT
      flyIcon.style.transform = iconT
      if (flyUnit) flyUnit.style.transform = unitT
      if (!reduce) pill.style.scale = flying ? String(0.9 + 0.1 * glass) : p === 1 ? '' : '0.9'

      const nowIn = p > 0.6
      if (nowIn !== docked) {
        docked = nowIn
        pill.classList.toggle('header-now--docked', nowIn)
        pill.inert = !nowIn
      }
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(apply) }
    const onResize = () => {
      measure()
      lastP = -1
      onScroll()
    }
    measure()
    apply()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      heroTemp.style.opacity = ''
      if (heroIcon) heroIcon.style.opacity = ''
      fly.style.opacity = ''
      flyTemp.style.transform = ''
      flyTemp.style.color = ''
      flyIcon.style.transform = ''
      if (flyUnit) flyUnit.style.transform = ''
      pill.style.opacity = ''
      pill.style.scale = ''
      pill.classList.remove('header-now--docked')
      pill.inert = true
    }
  }, [placeInHeader, heroUp, reordering, headerRef])

  return { setHeroTemp, nowRef, nowSpaceRef, flyRef, flyIconRef, flyTempRef, flyUnitRef }
}
