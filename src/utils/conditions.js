import { SNOW_CODES } from './weatherCodes'
export function isSnowing(current) {
  if (!current) return false
  if (SNOW_CODES.has(current.weather_code)) return true
  return current.temperature_2m != null && current.temperature_2m <= 32
}

export function getAQIInfo(aqi) {
  if (aqi <= 50)  return { label: 'Good',                          color: 'var(--cond-green)' }
  if (aqi <= 100) return { label: 'Moderate',                      color: 'var(--cond-yellow)' }
  if (aqi <= 150) return { label: 'Unhealthy for Sensitive Groups', color: 'var(--cond-orange)' }
  if (aqi <= 200) return { label: 'Unhealthy',                     color: 'var(--cond-red)' }
  if (aqi <= 300) return { label: 'Very Unhealthy',                color: 'var(--cond-purple)' }
  return                 { label: 'Hazardous',                     color: 'var(--cond-violet)' }
}

export function getWindInfo(speed) {
  if (speed < 5)  return { color: 'var(--cond-green)',  size: 13, label: 'Calm' }
  if (speed < 15) return { color: 'var(--cond-lime)',   size: 15, label: 'Light' }
  if (speed < 25) return { color: 'var(--cond-yellow)', size: 17, label: 'Breezy' }
  if (speed < 35) return { color: 'var(--cond-orange)', size: 19, label: 'Windy' }
  if (speed < 45) return { color: 'var(--cond-red)',    size: 21, label: 'Strong' }
  return               { color: 'var(--cond-purple)',   size: 23, label: 'Very strong' }
}

/** Dew point (°F) from the air temperature (°F) and relative humidity, by the Magnus formula. */
export function dewPointF(tempF, pct) {
  if (!Number.isFinite(tempF) || !(pct > 0)) return null
  const t = (tempF - 32) / 1.8
  const g = Math.log(Math.min(pct, 100) / 100) + (17.625 * t) / (243.04 + t)
  return ((243.04 * g) / (17.625 - g)) * 1.8 + 32
}

// How the air feels goes by its dew point (°F), as the National Weather Service puts it:
// comfortable to 55, sticky to 65, oppressive past that. Relative humidity alone calls any
// cold or rainy morning humid; it only says here whether mild air is dry or damp.
export function getHumidityInfo(pct, dewF) {
  const dew = Number.isFinite(dewF) ? dewF : 0
  if (dew >= 70) return { color: 'var(--cond-red)',    label: 'Oppressive' }
  if (dew >= 65) return { color: 'var(--cond-orange)', label: 'Muggy'      }
  if (dew >= 60) return { color: 'var(--cond-yellow)', label: 'Sticky'     }
  if (dew >= 55) return { color: 'var(--cond-lime)',   label: 'Fair'       }
  if (pct < 25)  return { color: 'var(--cond-blue)',   label: 'Dry'        }
  if (pct >= 80) return { color: 'var(--cond-green)',  label: 'Damp'       }
  return                { color: 'var(--cond-green)',  label: 'Good'       }
}

/** Sea level pressure, now and by the hour. An older saved forecast only has the ground's. */
export const pressureNow = (current) => current?.pressure_msl ?? current?.surface_pressure
export const pressureHours = (hourly) => hourly?.pressure_msl ?? hourly?.surface_pressure

// For pressure at sea level: at the ground it falls with height, and would call Denver stormy.
export function getPressureInfo(hpa) {
  if (hpa < 980)  return { color: 'var(--cond-red)',    label: 'Stormy'   }
  if (hpa < 1000) return { color: 'var(--cond-orange)', label: 'Low'      }
  if (hpa < 1020) return { color: 'var(--cond-green)',  label: 'Normal'   }
  if (hpa < 1030) return { color: 'var(--cond-blue)',   label: 'High'     }
  return               { color: 'var(--cond-purple)',   label: 'Very High' }
}

export function getVisibilityInfo(miles) {
  if (miles < 0.5) return { color: 'var(--cond-red)',    label: 'Dense Fog' }
  if (miles < 2)   return { color: 'var(--cond-orange)', label: 'Fog'       }
  if (miles < 5)   return { color: 'var(--cond-yellow)', label: 'Haze'      }
  if (miles < 10)  return { color: 'var(--cond-lime)',   label: 'Fair'      }
  return                { color: 'var(--cond-green)',    label: 'Clear'     }
}

// Plain-language notes explaining what each current reading actually means.
export function getHumidityNote(pct, dewF) {
  switch (getHumidityInfo(pct, dewF).label) {
    case 'Oppressive': return 'Oppressive; sweat barely evaporates.'
    case 'Muggy':      return 'Muggy; it will feel warmer than it is.'
    case 'Sticky':     return 'A little sticky, more so if you are active.'
    case 'Fair':       return 'Slightly humid but still comfortable.'
    case 'Dry':        return 'Very dry air; expect static and dry skin.'
    case 'Damp':       return 'Damp air, but too cool to feel muggy.'
    default:           return 'Comfortable; sweat evaporates easily.'
  }
}

export function getWindNote(speed) {
  if (speed < 5)  return 'Calm; smoke rises almost straight up.'
  if (speed < 15) return 'A light breeze you can feel on your face.'
  if (speed < 25) return 'Breezy; small branches sway.'
  if (speed < 35) return 'Windy; walking into it takes effort.'
  if (speed < 45) return 'Very windy; secure loose objects outside.'
  return 'Damaging winds are possible; stay indoors.'
}

export function getVisibilityNote(miles) {
  if (miles < 0.5) return 'Dense fog; driving is dangerous.'
  if (miles < 2)   return 'Fog; use low beams and slow down.'
  if (miles < 5)   return 'Haze is noticeably limiting distance.'
  if (miles < 10)  return 'Slight haze; mostly clear.'
  return 'Clear; distant objects look sharp.'
}

export function getUVNote(value) {
  const uv = Math.round(value)
  if (uv < 3)  return 'Low risk; no protection needed.'
  if (uv < 6)  return 'Moderate; sunscreen is recommended.'
  if (uv < 8)  return 'High; wear sunscreen and a hat.'
  if (uv < 11) return 'Very high; limit midday sun exposure.'
  return 'Extreme; avoid the sun around midday.'
}

export function getAQINote(aqi) {
  if (aqi <= 50)  return 'Air quality is good; no precautions needed.'
  if (aqi <= 100) return 'Acceptable; very sensitive people may want to ease up outdoors.'
  if (aqi <= 150) return 'Sensitive groups should limit prolonged outdoor exertion.'
  if (aqi <= 200) return 'Everyone should limit prolonged outdoor exertion.'
  if (aqi <= 300) return 'Avoid prolonged outdoor exertion.'
  return 'Avoid all outdoor exertion.'
}

export function getPrecipInfo(pct) {
  if (pct < 20) return { color: 'var(--cond-green)',  label: 'Unlikely'    }
  if (pct < 50) return { color: 'var(--cond-info)',   label: 'Possible'    }
  if (pct < 80) return { color: 'var(--cond-blue)',   label: 'Likely'      }
  return              { color: 'var(--cond-purple)',  label: 'Very Likely' }
}

export function getStormInfo(cape) {
  if (cape < 300)  return { color: 'var(--cond-green)',  label: 'Minimal'  }
  if (cape < 1000) return { color: 'var(--cond-lime)',   label: 'Low'      }
  if (cape < 2500) return { color: 'var(--cond-yellow)', label: 'Moderate' }
  if (cape < 4000) return { color: 'var(--cond-orange)', label: 'High'     }
  return                { color: 'var(--cond-red)',     label: 'Extreme'  }
}

// Snowfall over a period, in inches of snow (not water equivalent).
export function getSnowInfo(inches) {
  if (inches <= 0) return { color: 'var(--cond-green)',  label: 'None'       }
  if (inches < 1)  return { color: 'var(--cond-blue)',   label: 'Light'      }
  if (inches < 4)  return { color: 'var(--cond-yellow)', label: 'Moderate'   }
  if (inches < 8)  return { color: 'var(--cond-orange)', label: 'Heavy'      }
  return                { color: 'var(--cond-red)',     label: 'Very Heavy' }
}

export function getPressureTrend(hourly, hStart) {
  const series = pressureHours(hourly)
  if (!series || hStart < 3) return null
  const now  = series[hStart]
  const past = series[hStart - 3]
  if (now == null || past == null) return null
  const delta = now - past
  if (delta > 1)  return { label: 'Rising',  delta, note: 'Pressure is rising; conditions are improving.' }
  if (delta < -1) return { label: 'Falling', delta, note: 'Pressure is falling; conditions may deteriorate.' }
  return { label: 'Steady', delta, note: 'Pressure is steady; little change expected.' }
}

export const SEVERITY = ['fine', 'mild', 'moderate', 'severe']
// How many of the cutoffs a value has reached.
const reached = (v, cutoffs) => (Number.isFinite(v) ? cutoffs.filter(c => v >= c).length : 0)

/**
 * How bad a Details reading is, 0 fine to 3 severe (SEVERITY), on one scale: a 2 for wind is as
 * much trouble as a 2 for air quality. Sticky air and low pressure are never severe by
 * themselves. The chance of rain, the sun and the normals aren't good or bad, so they have none.
 */
export function detailSeverity(id, { stormIndex, dewF, windMph, gustMph, hpa, miles, uv, aqi } = {}) {
  switch (id) {
    case 'storm':      return Math.max(0, (stormIndex ?? 0) - 1)
    case 'humidity':   return reached(dewF, [60, 70])
    case 'wind':       return Math.max(reached(windMph, [20, 30, 40]), reached(gustMph, [30, 45, 58]))
    case 'pressure':   return Number.isFinite(hpa) ? (hpa < 980 ? 2 : hpa < 1000 ? 1 : 0) : 0
    case 'visibility': return Number.isFinite(miles) ? (miles < 0.5 ? 3 : miles < 2 ? 2 : miles < 5 ? 1 : 0) : 0
    case 'uv':         return reached(uv == null ? uv : Math.round(uv), [3, 6, 8])
    case 'aqi':        return reached(aqi, [51, 101, 151])
    default:           return 0
  }
}
