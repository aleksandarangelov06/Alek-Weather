// The animated sky's look for each kind of weather: the class that paints it, how dark it
// is, the card tint over it, and the browser and system bar colors that match it.

export function skyClass(code, isDay) {
  if (code == null) return ''
  if (code >= 95 && code <= 99) return 'sky-storm'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return isDay ? 'sky-rain-day' : 'sky-rain-night'
  if ((code >= 68 && code <= 77) || code === 85 || code === 86) return isDay ? 'sky-snow-day' : 'sky-snow-night'
  if (code === 45 || code === 48 || (code >= 4 && code <= 6)) return 'sky-fog'
  if (code === 3) return isDay ? 'sky-overcast-day' : 'sky-overcast-night'
  if (code === 2) return isDay ? 'sky-partly-day' : 'sky-partly-night'
  return isDay ? 'sky-clear-day' : 'sky-clear-night'
}

export const SKY_LEVEL = {
  'sky-clear-day':     'sky-lvl-slight',
  'sky-clear-night':   'sky-lvl-darkest',
  'sky-partly-day':    'sky-lvl-slight',
  'sky-partly-night':  'sky-lvl-dark',
  'sky-overcast-day':  'sky-lvl-medium',
  'sky-overcast-night':'sky-lvl-darkest',
  'sky-fog':           'sky-lvl-slight',
  'sky-rain-day':      'sky-lvl-dark',
  'sky-rain-night':    'sky-lvl-darkest',
  'sky-snow-day':      'sky-lvl-slight',
  'sky-snow-night':    'sky-lvl-dark',
  'sky-storm':         'sky-lvl-darkest',
}

const SKY_CARD_VARS = {
  'sky-clear-day':      { '--sky-card': '#2a6cb4', '--sky-card-deep': '#235d9e' },
  'sky-clear-night':    { '--sky-card': '#182452', '--sky-card-deep': '#111a3e' },
  'sky-partly-day':     { '--sky-card': '#3d6f9f', '--sky-card-deep': '#335f8a' },
  'sky-partly-night':   { '--sky-card': '#243447', '--sky-card-deep': '#1b2838' },
  'sky-overcast-day':   { '--sky-card': '#4e6572', '--sky-card-deep': '#41545f' },
  'sky-overcast-night': { '--sky-card': '#23343c', '--sky-card-deep': '#1a282e' },
  'sky-fog':            { '--sky-card': '#6b7f8a', '--sky-card-deep': '#5b6d77' },
  'sky-rain-day':       { '--sky-card': '#40535e', '--sky-card-deep': '#34454e' },
  'sky-rain-night':     { '--sky-card': '#1c2930', '--sky-card-deep': '#151f25' },
  'sky-snow-day':       { '--sky-card': '#647a89', '--sky-card-deep': '#556876' },
  'sky-snow-night':     { '--sky-card': '#2a3a42', '--sky-card-deep': '#202d34' },
  'sky-storm':          { '--sky-card': '#1a2038', '--sky-card-deep': '#12172a' },
}

export const SKY_THEME_COLOR = {
  'sky-clear-day':      ['#1565c0', '#081627'],
  'sky-clear-night':    ['#050d1f', '#050d1f'],
  'sky-partly-day':     ['#2e6da4', '#0d1926'],
  'sky-partly-night':   ['#0d1520', '#0d1520'],
  'sky-overcast-day':   ['#455a64', '#11181c'],
  'sky-overcast-night': ['#121a1d', '#121a1d'],
  'sky-fog':            ['#90a4ae', '#222b30'],
  'sky-rain-day':       ['#263238', '#1c2a38'],
  'sky-rain-night':     ['#1a2738', '#1a2738'],
  'sky-snow-day':       ['#78909c', '#161e23'],
  'sky-snow-night':     ['#1c2529', '#1c2529'],
  'sky-storm':          ['#0a0c14', '#0a0c14'],
}

// What the app carries while the sky is on: its card tints, and the color at the top of the
// sky in the light and dark themes, for the phone header's cover.
export const SKY_APP_VARS = Object.fromEntries(Object.entries(SKY_CARD_VARS).map(([sky, vars]) => {
  const [light, dark] = SKY_THEME_COLOR[sky]
  return [sky, { ...vars, '--sky-top-light': light, '--sky-top-dark': dark }]
}))

export const SKY_NAV_COLOR = {
  'sky-clear-day':      ['#81d4fa', '#174a7c'],
  'sky-clear-night':    ['#1a237e', '#1a237e'],
  'sky-partly-day':     ['#a8cce8', '#2e4d63'],
  'sky-partly-night':   ['#243040', '#243040'],
  'sky-overcast-day':   ['#90a4ae', '#2d3e47'],
  'sky-overcast-night': ['#243038', '#243038'],
  'sky-fog':            ['#cfd8dc', '#4a575f'],
  'sky-rain-day':       ['#546e7a', '#2b3e4e'],
  'sky-rain-night':     ['#1d2b3b', '#1d2b3b'],
  'sky-snow-day':       ['#b0bec5', '#32424b'],
  'sky-snow-night':     ['#2e3d44', '#2e3d44'],
  'sky-storm':          ['#1a1f38', '#1a1f38'],
}

// The night sky's stars, scattered once per page load.
export const STARS = Array.from({ length: 40 }, () => ({
  top:   `${Math.random() * 88 + 4}%`,
  left:  `${Math.random() * 92 + 2}%`,
  dur:   `${(Math.random() * 3 + 2).toFixed(1)}s`,
  delay: `${-(Math.random() * 4).toFixed(1)}s`,
}))
