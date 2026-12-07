// Shared by GlanceDetails (TodayCard.jsx) and BriefingCard.jsx.
import {
  CloudLightning, CloudHail, CloudSnow, CloudRain, CloudDrizzle, Wind, ThermometerSun,
  ThermometerSnowflake, CloudFog, Sun, Moon, CloudSun, Cloud, Haze,
} from 'lucide-react'
import { toTemp } from '../utils/weatherCodes'
import { formatWind } from '../utils/units'

// The same severity palette the readings use elsewhere in the app.
export const LEVEL_COLOR = {
  severe: 'var(--cond-red)', warning: 'var(--cond-orange)', caution: 'var(--cond-yellow)',
  info: 'var(--cond-info)', good: 'var(--cond-green)',
}

export function hazardIcon(h, night) {
  switch (h.id) {
    case 'storm': return CloudLightning
    case 'ice':   return CloudHail
    case 'snow':  return CloudSnow
    case 'rain':  return h.level === 'info' ? CloudDrizzle : CloudRain
    case 'wind':  return Wind
    case 'heat':  return ThermometerSun
    case 'cold':  return ThermometerSnowflake
    case 'fog':   return CloudFog
    case 'uv':    return Sun
    case 'air':   return Haze
    default:      return h.sky === 'clear' ? (night ? Moon : Sun) : h.sky === 'partly' ? CloudSun : Cloud
  }
}

// The one colour everything takes with colour coding off.
export const MONO_INK = 'color-mix(in srgb, var(--text-primary) 70%, transparent)'

/** How dayHazards words temperatures, wind and snow, in the person's units. */
export function hazardFmt(unit, units) {
  return {
    temp: (f) => `${toTemp(f, unit)}°`,
    wind: (mph) => formatWind(mph, units),
    snow: (inches) => {
      if (units?.precip === 'mm') {
        const cm = inches * 2.54
        return `${cm < 1 ? cm.toFixed(1) : Math.round(cm)} cm`
      }
      return `${inches < 1 ? inches.toFixed(1) : Math.round(inches)} in`
    },
  }
}
