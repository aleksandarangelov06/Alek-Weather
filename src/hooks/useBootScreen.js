import { useEffect, useState } from 'react'
import { liftNativeBoot } from '../utils/bootStage'
import { popHeroIcon } from '../utils/iconHandoff'
import { preloadSettings } from '../components/settingsChunk'
import { preloadParts } from '../components/lazyPart'

// Launch boot screen timing, in ms since page start. Kept short: the launch screen is a
// still logo, so it gets out of the way fast and, when the forecast is slow, hands the
// wait to LoadingScreen rather than sit there.
const BOOT_MIN_MS = 350
const BOOT_MAX_MS = 1200    // from mount: longest it waits for the forecast
const BOOT_PREP_MS = 150
const BOOT_FADE_MS = 220    // index.html's #boot transition
const BOOT_DONE_MS = 300

/**
 * Lifts the launch screen (index.html's #boot, and the APK's native one) once the first
 * forecast is in, or after BOOT_MAX_MS. Returns whether it has gone; once it has, the
 * parts split out of the startup code load in the background.
 */
export function useBootScreen({ hasSavedCity, weather, error }) {
  const bootReady = !hasSavedCity || !!weather || !!error
  const [bootHadReading] = useState(() => !!weather)
  const [bootTimedOut, setBootTimedOut] = useState(false)
  const [bootGone, setBootGone] = useState(() => !document.getElementById('boot'))
  useEffect(() => {
    const t = setTimeout(() => setBootTimedOut(true), BOOT_MAX_MS)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (!bootReady && !bootTimedOut) return
    const root = document.documentElement
    const boot = document.getElementById('boot')
    if (!boot) { delete root.dataset.boot; liftNativeBoot(); return }
    if (boot.classList.contains('boot--out')) return
    const ric = window.requestIdleCallback
    let t, idle
    const lift = () => {
      boot.classList.add('boot--out')
      root.dataset.boot = 'lifting'
      // The forecast's icon pops in as the launch screen fades.
      popHeroIcon()
      liftNativeBoot()
      setTimeout(() => {
        boot.remove()
        delete root.dataset.boot
        root.removeAttribute('data-boot-sky')
        root.style.removeProperty('--boot-sky')
        setBootGone(true)
      }, Math.max(BOOT_FADE_MS, BOOT_DONE_MS))
    }
    // In the APK the native screen does the fade and has been up since before the page
    // started, so there's no flash to hold off and no layer to prep: go once the
    // page has painted.
    if (root.hasAttribute('data-native-boot')) {
      let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(lift) })
      return () => cancelAnimationFrame(frame)
    }
    t = setTimeout(() => {
      boot.classList.add('boot--prep')
      t = setTimeout(() => {
        if (ric) idle = ric(lift, { timeout: 300 })
        else t = setTimeout(lift, 50)
      }, BOOT_PREP_MS)
    }, bootHadReading ? 0 : Math.max(0, BOOT_MIN_MS - performance.now()))
    return () => {
      clearTimeout(t)
      if (idle) window.cancelIdleCallback?.(idle)
    }
  }, [bootReady, bootTimedOut, bootHadReading])

  useEffect(() => {
    if (!bootGone) return
    const ric = window.requestIdleCallback
    // Everything split out of the startup code, so nothing waits when it's first opened.
    const preload = () => { preloadSettings(); preloadParts() }
    if (ric) {
      const id = ric(preload, { timeout: 3000 })
      return () => window.cancelIdleCallback?.(id)
    }
    const t = setTimeout(preload, 1500)
    return () => clearTimeout(t)
  }, [bootGone])

  return bootGone
}
