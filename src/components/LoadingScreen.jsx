import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cloneBootStage } from '../utils/bootStage'
import { handOffLoadingIcon, handOffLoadingWords, joinLaunchMotion } from '../utils/iconHandoff'
import { getWeatherInfo } from '../utils/weatherCodes'
import { ChangingIcon } from './ChangingIcon'

// Most loads are over before there's anything to say, so the icon has the screen to
// itself at first: [after this many ms, what it says from then on].
const LINES = [
  [4000, 'Getting the forecast'],
  [10000, 'Still loading. Your connection may be slow.'],
]

function useLoadingLine() {
  const [line, setLine] = useState(null)
  useEffect(() => {
    const timers = LINES.map(([ms, text]) => setTimeout(() => setLine(text), ms))
    return () => timers.forEach(clearTimeout)
  }, [])
  return line
}

/**
 * The phone's wait for a forecast: the weather `now` ({ code, isDay }) over the name of the
 * `place` it's for. Until that's known it's the app's logo, as on the launch screen.
 */
export function LoadingScreen({ place = '', now = null }) {
  const screenRef = useRef(null)
  const iconRef = useRef(null)
  const hostRef = useRef(null)
  const stageRef = useRef(null)
  const line = useLoadingLine()
  // Under the launch screen, which looks just like this one: already in place when it lifts.
  const [launching] = useState(() => document.documentElement.dataset.boot === 'cover')
  const [held, setHeld] = useState(launching) // its icon stays still until the launch screen lifts

  const icon = now?.code != null ? getWeatherInfo(now.code, !now.isDay, now.severe).icon : null

  // Going: the icon flies to its place in the forecast. A layout cleanup, so it's measured
  // while still on screen, before the page paints.
  useLayoutEffect(() => () => {
    if (iconRef.current) handOffLoadingIcon(iconRef.current.firstElementChild, { fly: true })
    else if (stageRef.current) handOffLoadingIcon(stageRef.current)
  }, [])
  useLayoutEffect(() => {
    const screen = screenRef.current
    return () => handOffLoadingWords(screen)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const root = document.documentElement
    let raf = 0
    let watch = null
    const add = () => {
      const stage = cloneBootStage()
      if (!stage) return
      host.appendChild(stage)
      stageRef.current = stage
    }
    const place = () => { raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { setHeld(false); add() }) }) }
    if (root.dataset.boot === 'cover') {
      watch = new MutationObserver(() => {
        if (root.dataset.boot === 'cover') return
        watch.disconnect()
        watch = null
        joinLaunchMotion(iconRef.current?.firstElementChild)
        setHeld(false)
        add()
      })
      watch.observe(root, { attributes: true, attributeFilter: ['data-boot'] })
    } else {
      place()
    }
    return () => {
      watch?.disconnect()
      cancelAnimationFrame(raf)
      stageRef.current?.remove()
      stageRef.current = null
    }
  }, [])

  return (
    <div ref={screenRef} className={`loading-screen loading-cycle${launching ? ' loading-cycle--launch' : ''}${held ? ' loading-cycle--held' : ''}`} role="status">
      <div className={`loading-cycle-host${icon ? ' is-known' : ''}`} aria-hidden="true">
        <div ref={hostRef} className="loading-cycle-logo" />
        {icon && <div ref={iconRef} className="loading-cycle-live"><ChangingIcon id={icon} /></div>}
      </div>
      <div className="loading-cycle-text">
        <span className="loading-cycle-sr">Loading weather</span>
        <p className="loading-cycle-place">{place && <span key={place}>{place}</span>}</p>
        {line && <p key={line} className="loading-cycle-line">{line}</p>}
      </div>
      {launching && <p className="loading-cycle-studio" aria-hidden="true">Alek Studios&#8482;</p>}
    </div>
  )
}
