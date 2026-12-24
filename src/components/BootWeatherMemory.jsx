import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import {
  artKey, artName, artPx, bootCanMove, freezeIcon, keepBootPlanFor, planSlots, planUntil, restyleBootPlan, saveBootArt,
  saveBootMotion, saveBootPlan, savedArt,
} from '../utils/bootWeather'
import { captureMotion } from '../utils/bootMotion'
import { samePlace } from '../utils/notifications'
import { useIconSet } from '../utils/iconSet'
import { WeatherIcon } from './WeatherIcon'

const SETTLE_MS = 1500 // well clear of the launch, and of the updates that follow a forecast

const isDark = (darkMode) => darkMode === 'on'
  || (darkMode !== 'off' && window.matchMedia('(prefers-color-scheme: dark)').matches)

const isMoving = (iconMotion) => iconMotion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

function savePlan({ slots, place, updated }, key) {
  const { skies } = savedArt(key)
  saveBootPlan({
    place,
    slots: slots.map((s) => ({ ...s, icon: artName(s.icon), sky: skies[s.sky] ?? null })),
    until: planUntil(updated),
  })
}

/**
 * Saves the coming hours' weather at `openPlace`, where the app opens, for the next launch
 * screen. Icons and skies not saved yet are put in the page for a moment, out of sight, so
 * they're drawn in the style and theme in use. Renders nothing otherwise.
 */
export function BootWeatherMemory({ ready, openPlace, location, weather, liveCode, updated, effects, darkMode, iconMotion }) {
  const hostRef = useRef(null)
  const iconSet = useIconSet()
  const [drawing, setDrawing] = useState(null) // { key, icons, skies, plan, moving }

  useEffect(() => {
    if (ready) keepBootPlanFor(openPlace)
  }, [ready, openPlace])

  // Draws what isn't saved yet, then saves `plan`, if there is one.
  const prepare = (icons, skies, plan) => {
    const motion = isMoving(iconMotion)
    const key = artKey({ effects, dark: isDark(darkMode), motion })
    const art = savedArt(key)
    const missing = {
      icons: icons.filter((id) => !(motion && bootCanMove() ? art.moving : art.icons).includes(artName(id))),
      skies: effects ? skies.filter((c) => !art.skies[c]) : [],
    }
    if (missing.icons.length || missing.skies.length) setDrawing({ key, ...missing, plan, moving: motion && bootCanMove() })
    else if (plan) savePlan(plan, key)
  }

  // Another icon style, or icons that move or don't: the next launch is in it at once, whatever place is on show and
  // however soon the app is closed.
  const iconLook = `${iconSet}|${iconMotion}`
  const prepared = useRef(null)
  const restyle = useEffectEvent(() => {
    const icons = restyleBootPlan()
    // Just launched, nothing is drawn yet: that waits until the page has settled, below.
    if (prepared.current && prepared.current !== iconLook) prepare(icons, [], null)
    prepared.current = iconLook
  })
  useEffect(() => {
    if (ready) restyle()
  }, [ready, iconLook])

  const showsIt = ready && !!weather && !!updated && samePlace(location, openPlace)
  const slots = useMemo(
    () => (showsIt ? planSlots({ weather, liveCode, updated }) : null),
    [showsIt, weather, liveCode, updated],
  )

  const remember = useEffectEvent(() => prepare(
    [...new Set(slots.map((s) => s.icon))], [...new Set(slots.map((s) => s.sky))], { slots, place: openPlace, updated },
  ))
  useEffect(() => {
    if (!slots) return
    const ric = window.requestIdleCallback
    let idle = 0
    const t = setTimeout(() => {
      if (ric) idle = ric(() => remember(), { timeout: 3000 })
      else remember()
    }, SETTLE_MS)
    return () => {
      clearTimeout(t)
      if (idle) window.cancelIdleCallback?.(idle)
    }
  }, [slots, iconLook, effects, darkMode])

  useEffect(() => {
    const host = hostRef.current
    if (!drawing || !host) return
    const { key, plan } = drawing
    const px = artPx()
    const icons = [...host.querySelectorAll('[data-icon]')]
      .map((el) => [artName(el.dataset.icon), el.querySelector('svg')]).filter(([, svg]) => svg)
    const frozen = Object.fromEntries(icons.map(([name, svg]) => [name, freezeIcon(svg, px)]))
    const skies = {}
    for (const el of host.querySelectorAll('[data-sky-class]')) {
      const bg = getComputedStyle(el).backgroundImage
      if (bg.includes('gradient(')) skies[el.dataset.skyClass] = bg
    }
    let dropped = false
    const save = async () => {
      await saveBootArt(key, frozen, skies)
      if (plan) savePlan(plan, key)
      if (!drawing.moving) return
      // The pictures come first: without their motion, the launch screen shows them still.
      host.classList.remove('boot-probe--still')
      for (const [name, svg] of icons) {
        const motion = await captureMotion(svg, px)
        if (dropped) return
        saveBootMotion(key, name, motion)
      }
    }
    save()
      .catch(() => { /* not drawn or no room: the last look stays */ })
      .finally(() => { if (!dropped) setDrawing(null) })
    return () => { dropped = true }
  }, [drawing])

  if (!drawing) return null
  return (
    <div ref={hostRef} key={drawing.key + drawing.icons} className="loading-cycle boot-probe boot-probe--still" aria-hidden="true">
      {drawing.icons.map((id) => <div key={id} data-icon={id} className="loading-cycle-live"><WeatherIcon id={id} /></div>)}
      {drawing.skies.map((c) => <div key={c} data-sky-class={c} className={`sky-bg ${c}`} />)}
    </div>
  )
}
