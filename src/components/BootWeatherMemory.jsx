import { useEffect, useMemo, useRef, useState } from 'react'
import { artPx, freezeIcon, keepBootPlanFor, planSlots, planUntil, saveBootIcons, saveBootPlan } from '../utils/bootWeather'
import { samePlace } from '../utils/notifications'
import { useIconSet } from '../utils/iconSet'
import { WeatherIcon } from './WeatherIcon'

const SETTLE_MS = 1500 // well clear of the launch, and of the updates that follow a forecast

/**
 * Saves the coming hours' weather at `openPlace`, where the app opens, for the next launch
 * screen. The icons and skies it needs are put in the page for a moment, out of sight, so
 * they're drawn in the style and theme in use. Renders nothing otherwise.
 */
export function BootWeatherMemory({ ready, openPlace, location, weather, liveCode, updated, effects, darkMode }) {
  const hostRef = useRef(null)
  const iconSet = useIconSet()
  const [drawing, setDrawing] = useState(null)

  useEffect(() => {
    if (ready) keepBootPlanFor(openPlace)
  }, [ready, openPlace])

  const showsIt = ready && !!weather && !!updated && samePlace(location, openPlace)
  const slots = useMemo(
    () => (showsIt ? planSlots({ weather, liveCode, updated }) : null),
    [showsIt, weather, liveCode, updated],
  )

  useEffect(() => {
    if (!slots) return
    const ric = window.requestIdleCallback
    let idle = 0
    const draw = () => setDrawing(slots)
    const t = setTimeout(() => { if (ric) idle = ric(draw, { timeout: 3000 }); else draw() }, SETTLE_MS)
    return () => {
      clearTimeout(t)
      if (idle) window.cancelIdleCallback?.(idle)
    }
  }, [slots, iconSet, effects, darkMode])

  useEffect(() => {
    const host = hostRef.current
    if (!drawing || !host) return
    const px = artPx()
    const frozen = {}
    for (const el of host.querySelectorAll('[data-icon]')) {
      const svg = el.querySelector('svg')
      if (svg) frozen[el.dataset.icon] = freezeIcon(svg, px)
    }
    const skies = {}
    for (const el of host.querySelectorAll('[data-sky-class]')) {
      const bg = getComputedStyle(el).backgroundImage
      if (bg.includes('gradient(')) skies[el.dataset.skyClass] = bg
    }
    const place = openPlace
    const plan = drawing.map((s) => ({ ...s, sky: skies[s.sky] ?? null }))
    setDrawing(null)
    saveBootIcons(frozen, px)
      .then(() => saveBootPlan({ place, slots: plan, until: planUntil(updated) }))
      .catch(() => { /* not drawn or no room: the last look stays */ })
  }, [drawing]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!drawing) return null
  const icons = [...new Set(drawing.map((s) => s.icon))]
  const skies = effects ? [...new Set(drawing.map((s) => s.sky))] : []
  return (
    <div ref={hostRef} className="loading-cycle boot-probe" aria-hidden="true">
      {icons.map((id) => <div key={id} data-icon={id} className="loading-cycle-live"><WeatherIcon id={id} /></div>)}
      {skies.map((c) => <div key={c} data-sky-class={c} className={`sky-bg ${c}`} />)}
    </div>
  )
}
