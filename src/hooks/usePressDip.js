import { useEffect } from 'react'

// The header buttons and the hero's save and Home buttons dip while pressed, and stay
// down at least this long so a quick tap still shows.
const PRESS_DIP_MIN_MS = 110
const PRESS_DIP_SELECTOR = '.app-header .header-icon-btn, .app-header .settings-btn, .current-card .fav-btn, .current-card .save-btn'

export function usePressDip() {
  useEffect(() => {
    let pressed = null
    let downAt = 0
    let releaseTimer = 0
    const release = () => {
      const el = pressed
      if (!el) return
      pressed = null
      const wait = Math.max(0, PRESS_DIP_MIN_MS - (performance.now() - downAt))
      releaseTimer = setTimeout(() => el.removeAttribute('data-pressed'), wait)
    }
    const onDown = (e) => {
      const el = e.target.closest?.(PRESS_DIP_SELECTOR)
      if (!el) return
      clearTimeout(releaseTimer)
      if (pressed && pressed !== el) pressed.removeAttribute('data-pressed')
      pressed = el
      downAt = performance.now()
      el.setAttribute('data-pressed', '')
    }
    document.addEventListener('pointerdown', onDown, { passive: true })
    document.addEventListener('pointerup', release, { passive: true })
    document.addEventListener('pointercancel', release, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('pointerup', release)
      document.removeEventListener('pointercancel', release)
      clearTimeout(releaseTimer)
    }
  }, [])
}
