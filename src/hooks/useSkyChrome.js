import { useEffect } from 'react'
import { SKY_NAV_COLOR, SKY_THEME_COLOR } from '../app/sky'
import { rememberBootLook } from '../utils/bootStage'

const BOOT_SKY_KEY = 'alek-weather-boot-sky'

/** The browser's theme color and the page behind the system bars, in the sky's colors. */
export function useBarColors({ barSkyC, darkMode }) {
  useEffect(() => {
    const metas = document.querySelectorAll('meta[name="theme-color"]')
    const skyActive = barSkyC && SKY_THEME_COLOR[barSkyC]
    const apply = (dark) => {
      const color = skyActive ? SKY_THEME_COLOR[barSkyC][dark ? 1 : 0] : (dark ? '#000000' : '#f0f2f5')
      metas.forEach(m => { m.content = color })
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
      document.body.style.backgroundColor = skyActive ? SKY_NAV_COLOR[barSkyC][dark ? 1 : 0] : ''
    }
    if (darkMode === 'on')  { apply(true);  return }
    if (darkMode === 'off') { apply(false); return }
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    apply(mq.matches)
    const handler = (e) => apply(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [darkMode, barSkyC])
}

/**
 * Keeps the sky on show for the next launch, so the boot screen opens in it, and paints
 * it onto the boot screen if that is still up.
 */
export function useBootSkyMemory({ skyBgRef, hasWeather, splashOwnsSky, darkMode, skyC, weatherAnimations, skyLat, skyLon }) {
  useEffect(() => {
    if (!hasWeather || splashOwnsSky) return
    const save = () => {
      const bg = skyBgRef.current ? getComputedStyle(skyBgRef.current).backgroundImage : ''
      const sky = bg.includes('gradient(') ? bg : null
      try {
        if (sky && skyLat != null) {
          const at = [Math.round(skyLat * 100) / 100, Math.round(skyLon * 100) / 100]
          localStorage.setItem(BOOT_SKY_KEY, JSON.stringify({ bg: sky, at }))
        } else localStorage.removeItem(BOOT_SKY_KEY)
      } catch { /* not kept: the next boot screen is plain */ }
      rememberBootLook()
      if (!document.getElementById('boot')) return
      const root = document.documentElement
      if (sky) {
        root.style.setProperty('--boot-sky', sky)
        root.setAttribute('data-boot-sky', '')
      } else root.removeAttribute('data-boot-sky')
    }
    save()
    // On the System theme the sky's dark version follows the OS setting.
    if (darkMode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', save)
    return () => mq.removeEventListener('change', save)
  }, [darkMode, skyC, hasWeather, weatherAnimations, skyLat, skyLon, splashOwnsSky, skyBgRef])
}
