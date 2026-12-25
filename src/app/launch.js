import { placeFromUrl } from '../utils/pageUrl'
import { IS_ANDROID_APP } from '../utils/version'
import {
  MAX_FIX_AGE_MS, loadOpenTo, lastKnownFix, chooseOpenPlace, followedPlace, hasInstantFix, loadAutoPlace,
} from '../utils/openPlace'

export function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') }
  catch { return null }
}

// The place the app opens to: Home (or the first saved place), or with "Open to: Nearest
// saved place" whichever saved place the device is near. Decided before anything draws, so
// the boot screen and the cached reading are already the right place's. The Android app
// knows the phone's last position at once; a browser only after a moment, so there it opens
// to the place it opened to last time. Either way useOpenPlace checks a fresh position next.
// A link to a place (?place=…&lat=…&lon=…) beats all of that, and nothing moves it off. Not in
// the Android app: nothing links into it, and Android brings its last address back when it
// reopens the app after closing it in the background, which would always win.
export const LAUNCH = (() => {
  const linked = IS_ANDROID_APP ? null : placeFromUrl()
  if (linked) return { place: linked, byFix: false, at: Date.now(), linked: true }
  try {
    const home = JSON.parse(localStorage.getItem('alek-weather-home'))
    const cities = JSON.parse(localStorage.getItem('alek-weather-saved')) ?? []
    const openTo = loadOpenTo()
    if (openTo === 'nearest' && !hasInstantFix()) {
      const last = followedPlace({ openTo, autoPlace: loadAutoPlace(), home, cities })
      return { place: last ?? chooseOpenPlace({ openTo, fix: null, home, cities }), byFix: false, at: Date.now() }
    }
    const fix = openTo === 'nearest' ? lastKnownFix() : null
    const usable = !!fix && (fix.at == null || Date.now() - fix.at <= MAX_FIX_AGE_MS)
    return { place: chooseOpenPlace({ openTo, fix, home, cities }), byFix: usable, at: Date.now() }
  } catch { return { place: null, byFix: false, at: Date.now() } }
})()
export const INITIAL_CITY = LAUNCH.place
export const HAS_SAVED_CITY = !!INITIAL_CITY
