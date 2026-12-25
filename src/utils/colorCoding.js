// Color coding: what Settings keeps, and what the cards are told to draw.
//
// Three kinds of color. Temperatures (hourly, daily) are always colored, on one scale from cold
// to hot. The hourly blocks (sky) go by their weather. Conditions (glance: the Briefing, details) are colored by how much attention they
// need, and Details can hold back until a reading is worth a look.

export const DETAIL_MODES = ['off', 'alerts', 'all']

export const DEFAULT_COLOR_SETTINGS = {
  on: true, hourly: true, daily: true, glow: true, sky: true, glance: true, details: 'alerts',
}

const PARTS = ['hourly', 'daily', 'glance', 'details']

/** The settings from what was stored, bringing older saves up to date. */
export function readColorSettings(saved) {
  if (!saved || typeof saved !== 'object') return DEFAULT_COLOR_SETTINGS
  const next = { ...DEFAULT_COLOR_SETTINGS }
  for (const key of ['on', 'hourly', 'daily', 'glow', 'sky', 'glance']) {
    if (typeof saved[key] === 'boolean') next[key] = saved[key]
  }
  // Frost was a switch of its own: the one for both is on if either was.
  if (saved.frost === true) next.glow = true
  if (DETAIL_MODES.includes(saved.details)) next.details = saved.details
  else if (saved.details === false) next.details = 'off'
  // The main switch used to turn every part off rather than being a setting of its own, so
  // there is nothing left of the choices from before: turning it back on starts over.
  if (typeof saved.on !== 'boolean' && PARTS.every((key) => saved[key] === false)) {
    return { ...DEFAULT_COLOR_SETTINGS, on: false }
  }
  return next
}

/** What each card draws: everything off with the main switch, and `details` false when off. */
export function activeColorCoding(settings) {
  const { on } = settings
  return {
    current: false,  // the big temperature on Home is never colored
    hourly: on && settings.hourly,
    daily: on && settings.daily,
    glow: on && settings.glow,
    frost: on && settings.glow,  // the cold end of the same glow
    sky: on && settings.sky,
    glance: on && settings.glance,
    details: on && settings.details !== 'off' ? settings.details : false,
    pages: on,  // a full-screen page is in color even when the card it opens from is plain
  }
}

/** Whether any temperature is colored, for the glow to go on. */
export const colorsTemperatures = (settings) => settings.hourly || settings.daily

// Levels that are nothing out of the ordinary.
const CALM_COLORS = new Set(['var(--cond-green)', 'var(--cond-lime)'])

/**
 * The color a Details reading takes, or undefined for plain text. `mode` is the active
 * `details` value; `calm` is for readings whose level color alone doesn't say.
 */
export function detailColor(mode, color, calm = CALM_COLORS.has(color)) {
  if (!mode || !color) return undefined
  return mode === 'all' || !calm ? color : undefined
}

/** High pressure means settled weather, whatever its color: only low pressure needs a look. */
export const calmPressure = (hpa) => !(hpa < 1000)
