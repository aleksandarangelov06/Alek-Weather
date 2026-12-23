import { useEffect } from 'react'
import { SKY_NAV_COLOR, SKY_THEME_COLOR } from '../app/sky'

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
