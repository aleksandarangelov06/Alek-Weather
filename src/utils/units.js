export const UNIT_GROUPS = {
  wind: {
    label: 'Wind',
    storageKey: 'alek-weather-unit-wind',
    fallback: 'mph',
    canonical: 'mph',
    options: [
      { value: 'mph', label: 'mph',  suffix: 'mph',  decimals: 0, from: (v) => v },
      { value: 'kmh', label: 'km/h', suffix: 'km/h', decimals: 0, from: (v) => v * 1.609344 },
      { value: 'ms',  label: 'm/s',  suffix: 'm/s',  decimals: 1, from: (v) => v * 0.44704 },
      { value: 'kn',  label: 'kn',   suffix: 'kn',   decimals: 0, from: (v) => v * 0.868976 },
    ],
  },
  pressure: {
    label: 'Pressure',
    storageKey: 'alek-weather-unit-pressure',
    fallback: 'inHg',
    canonical: 'hPa',
    options: [
      { value: 'inHg', label: 'inHg', suffix: 'inHg', decimals: 2, from: (v) => v / 33.8639 },
      { value: 'hPa',  label: 'hPa',  suffix: 'hPa',  decimals: 0, from: (v) => v },
      { value: 'mmHg', label: 'mmHg', suffix: 'mmHg', decimals: 0, from: (v) => v * 0.750062 },
    ],
  },
  visibility: {
    label: 'Distance', // visibility, and how far off the radar card says rain is
    storageKey: 'alek-weather-unit-visibility',
    fallback: 'mi',
    canonical: 'm',
    options: [
      { value: 'mi', label: 'mi', suffix: 'mi', decimals: 1, from: (v) => v / 1609.34 },
      { value: 'km', label: 'km', suffix: 'km', decimals: 1, from: (v) => v / 1000 },
    ],
  },
  precip: {
    label: 'Precipitation',
    storageKey: 'alek-weather-unit-precip',
    fallback: 'in',
    canonical: 'in',
    options: [
      { value: 'in', label: 'in', suffix: 'in', decimals: 2, from: (v) => v },
      { value: 'mm', label: 'mm', suffix: 'mm', decimals: 1, from: (v) => v * 25.4 },
    ],
  },
}

export const UNIT_GROUP_KEYS = Object.keys(UNIT_GROUPS)

export const DEFAULT_UNITS = Object.fromEntries(
  UNIT_GROUP_KEYS.map((g) => [g, UNIT_GROUPS[g].fallback]),
)

// Everything at once, the temperature with it, for the Imperial/Metric switch.
export const UNIT_SYSTEMS = {
  imperial: { temp: 'F', wind: 'mph', pressure: 'inHg', visibility: 'mi', precip: 'in' },
  metric: { temp: 'C', wind: 'kmh', pressure: 'hPa', visibility: 'km', precip: 'mm' },
}

/** 'imperial' or 'metric' when every unit is that system's, null for a mix. */
export function unitSystemOf(temp, units) {
  return Object.keys(UNIT_SYSTEMS).find((id) => {
    const system = UNIT_SYSTEMS[id]
    return system.temp === temp && UNIT_GROUP_KEYS.every((g) => system[g] === units?.[g])
  }) ?? null
}

export function loadUnits() {
  const out = { ...DEFAULT_UNITS }
  for (const g of UNIT_GROUP_KEYS) {
    const saved = localStorage.getItem(UNIT_GROUPS[g].storageKey)
    if (saved && UNIT_GROUPS[g].options.some((o) => o.value === saved)) out[g] = saved
  }
  return out
}

export function saveUnit(group, value) {
  localStorage.setItem(UNIT_GROUPS[group].storageKey, value)
}

function optionFor(group, units) {
  const g = UNIT_GROUPS[group]
  return g.options.find((o) => o.value === units?.[group]) ?? g.options[0]
}

export function unitValue(group, canonical, units) {
  if (canonical == null || !Number.isFinite(canonical)) return null
  const opt = optionFor(group, units)
  return Number(opt.from(canonical).toFixed(opt.decimals))
}

export function unitText(group, canonical, units) {
  if (canonical == null || !Number.isFinite(canonical)) return null
  const opt = optionFor(group, units)
  return opt.from(canonical).toFixed(opt.decimals)
}

export function unitSuffix(group, units) {
  return optionFor(group, units).suffix
}

// Value and suffix together, the common case: "10 mph", "29.90 inHg".
export function formatUnit(group, canonical, units, fallback = '-') {
  const text = unitText(group, canonical, units)
  return text == null ? fallback : `${text} ${unitSuffix(group, units)}`
}

export const formatWind       = (mph, units, fallback)    => formatUnit('wind', mph, units, fallback)
export const formatPressure   = (hpa, units, fallback)    => formatUnit('pressure', hpa, units, fallback)
export const formatVisibility = (metres, units, fallback) => formatUnit('visibility', metres, units, fallback)
// The visibility now: "About 2 mi" when it's worked out from the stations around (sight.js).
export function visibilityNow(current, units) {
  const text = unitText('visibility', current?.visibility, units)
  if (text == null) return null
  return current.visibility_estimated ? `About ${text.replace(/\.0$/, '')}` : text
}
export const formatPrecip     = (inches, units, fallback) => formatUnit('precip', inches, units, fallback)

export const snowText = (inches, units) =>
  units?.precip === 'mm' ? `${(inches * 2.54).toFixed(1)} cm` : `${inches.toFixed(1)} in`

/** A forecast amount no finer than a forecast can be: "86.6 mm" is "87 mm", "3.41 in" is "3.4 in". */
export function roughAmount(text) {
  const [number, unit] = text.split(' ')
  const v = Number(number)
  if (v >= 10) return `${Math.round(v)} ${unit}`
  return unit === 'in' && v >= 1 ? `${v.toFixed(1)} ${unit}` : text
}

export function formatUnitDelta(group, canonicalDelta, units) {
  if (canonicalDelta == null || !Number.isFinite(canonicalDelta)) return null
  const opt = optionFor(group, units)
  const magnitude = Math.abs(opt.from(canonicalDelta)).toFixed(opt.decimals)
  return `${canonicalDelta > 0 ? '+' : '−'}${magnitude} ${opt.suffix}`
}
