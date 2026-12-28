import { useEffect, useState } from 'react'
import { liftNativeBoot, nativeBootGone, nativeBootSettled } from '../utils/bootStage'
import { flyLaunchIcon } from '../utils/iconHandoff'
import { preloadSettings } from '../components/settingsChunk'
import { preloadExplore } from '../components/exploreChunk'
import { preloadParts } from '../components/lazyPart'

// Launch boot screen timing, in ms since page start. Kept short: when the forecast is slow
// it hands the wait to LoadingScreen, which looks the same.
const BOOT_MIN_MS = 350
const BOOT_MAX_MS = 1200    // from mount: longest it waits for the forecast
const BOOT_PREP_MS = 150
const BOOT_DONE_MS = 300    // past index.html's #boot fade, and BootOverlay.kt's
const SETTLE_MAX_MS = 2500 // longest it waits for the APK's launch screen to be in place
const FLIGHT_MAX_MS = 4000  // a page out of sight never finishes the icon's flight
const LANDED_MS = 60        // the icon's landing gets its own frames

const wait = (ms) => new Promise((done) => setTimeout(done, ms))

/**
 * Lifts the launch screen (index.html's #boot, and the APK's native one) once the first
 * forecast is in, or after BOOT_MAX_MS. Its icon travels to the current weather card.
 * `settled` is false while the forecast on show is an old one that disagrees with the launch
 * screen, so a newer one gets the chance to land first. Returns whether it has gone; once it
 * has, the parts split out of the startup code load in the background.
 */
export function useBootScreen({ hasSavedCity, weather, error, settled = true }) {
  const bootReady = !hasSavedCity || !!error || (!!weather && settled)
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
    const native = root.hasAttribute('data-native-boot')
    let t, idle, frame
    const twoFrames = (then) => { frame = requestAnimationFrame(() => { frame = requestAnimationFrame(then) }) }
    const whenIdle = (then) => {
      if (ric) idle = ric(then, { timeout: 300 })
      else t = setTimeout(then, 50)
    }
    const settledBy = performance.now() + SETTLE_MAX_MS
    const whenSettled = (then) => {
      if (nativeBootSettled() || performance.now() > settledBy) then()
      else frame = requestAnimationFrame(() => whenSettled(then))
    }
    const lift = () => {
      root.dataset.boot = 'lifting'
      // With LoadingScreen behind it, the same words are there already: they stay put.
      const reveal = !document.querySelector('.loading-screen')
      const flight = flyLaunchIcon(boot, native ? nativeBootGone() : null)
      boot.classList.toggle('boot--reveal', reveal)
      boot.classList.add('boot--out')
      // The native screen starts its fade once the icon under it has been painted.
      requestAnimationFrame(() => requestAnimationFrame(() => liftNativeBoot(reveal)))
      // The sky's animation (held by data-boot) and the background loading start after the
      // icon has landed, so neither takes frames from it.
      const landed = Promise.race([flight.then(() => wait(LANDED_MS)), wait(FLIGHT_MAX_MS)])
      Promise.all([landed, wait(BOOT_DONE_MS)]).then(() => {
        boot.remove()
        delete root.dataset.boot
        for (const name of ['data-boot-sky', 'data-boot-now', 'data-boot-name']) root.removeAttribute(name)
        // The --boot-* variables stay: only #boot read them, and taking a variable off the root
        // restyles the whole page.
        setBootGone(true)
      })
    }
    // In the APK the native screen has been up since before the page started, so there's no
    // flash to hold off and no layer to prep: go once the page has painted and gone quiet.
    if (native) twoFrames(() => whenSettled(() => whenIdle(lift)))
    else {
      t = setTimeout(() => {
        boot.classList.add('boot--prep')
        t = setTimeout(() => whenIdle(lift), BOOT_PREP_MS)
      }, bootHadReading ? 0 : Math.max(0, BOOT_MIN_MS - performance.now()))
    }
    return () => {
      clearTimeout(t)
      cancelAnimationFrame(frame)
      if (idle) window.cancelIdleCallback?.(idle)
    }
  }, [bootReady, bootTimedOut, bootHadReading])

  useEffect(() => {
    if (!bootGone) return
    const ric = window.requestIdleCallback
    // Everything split out of the startup code, so nothing waits when it's first opened.
    const preload = () => { preloadSettings(); preloadParts(); preloadExplore() }
    if (ric) {
      const id = ric(preload, { timeout: 3000 })
      return () => window.cancelIdleCallback?.(id)
    }
    const t = setTimeout(preload, 1500)
    return () => clearTimeout(t)
  }, [bootGone])

  return bootGone
}
