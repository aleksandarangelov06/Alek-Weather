// Dev only: hold a loading animation on screen to look at it.
//   ?loading        the forecast's loading screen, for good (skipping the start screen)
//   ?loading=radar  the radar's loader (the beam on a phone, the weather layers on a computer)
// Does nothing in a production build.
export const HOLD_LOADING = (() => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  const v = new URLSearchParams(window.location.search).get('loading')
  if (v == null) return null
  return v === 'radar' ? 'radar' : 'forecast'
})()

