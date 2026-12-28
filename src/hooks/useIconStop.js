import { useLayoutEffect, useRef, useState } from 'react'

const RAY_STEP = 45 // eight rays: turned this far, a sun looks the same

const running = (el, name) => el.getAnimations().find((a) => a.animationName === name)?.effect.getComputedTiming().progress

/** Notes how every moving part under `root` is posed, for the stop to start from (`.stops` in 05-current.css). */
function notePoses(root) {
  const notes = []
  for (const icon of root.querySelectorAll('.weather-icon')) {
    // Drops finish the fall they're in. Each one's pool and splash go by the same clock.
    const falls = [...icon.querySelectorAll('.wi-part--drops .wi-mote, .wi-part--pellets .wi-mote')].map((el) => running(el, 'wi-drop') ?? running(el, 'wi-drop-ice') ?? running(el, 'wi-pellet') ?? running(el, 'wi-hail') ?? 0)
    for (const part of icon.querySelectorAll('.wi-part--drops, .wi-part--pools, .wi-part--splashes, .wi-part--pellets')) {
      part.querySelectorAll('.wi-mote').forEach((el, i) => {
        // From one fall back, so the last splash isn't cut off.
        notes.push([el, { '--fall-at': `calc(var(--fall-ms) * ${-(1 + (falls[i] ?? 0))})`, '--falls-more': '1' }])
      })
    }
    for (const el of icon.querySelectorAll('.wi-part--rays')) {
      const turn = (running(el, 'wi-spin') ?? 0) * 360
      notes.push([el, { '--stop-turn': `${(turn % RAY_STEP) - 90}deg` }])
    }
    for (const el of icon.querySelectorAll('.wi-part--body, .wi-part--puff, .wi-part--mist, .wi-part--hang, .wi-part--moon, .wi-part--caps .wi-mote, .wi-part--bars .wi-mote, .wi-sway, .wi-part--glints > path')) {
      const { transform, translate, scale, opacity } = getComputedStyle(el)
      notes.push([el, { '--stop-from': transform, '--stop-shift': translate, '--stop-scale': scale, '--stop-fade': opacity }])
    }
    // How far a gust has blown through (wi-draw).
    for (const el of icon.querySelectorAll('.wi-draw')) notes.push([el, { '--stop-dash': getComputedStyle(el).strokeDashoffset }])
  }
  // All read first, then written, so the page is only laid out once.
  for (const [el, vars] of notes) for (const [name, value] of Object.entries(vars)) el.style.setProperty(name, value)
}

/**
 * For a group of preview icons that `playing` starts and stops: they come to rest the way the
 * daily forecast's icons do, from wherever they were. Give the group `ref`, and each icon's box `cell`.
 */
export function useIconStop(playing) {
  const ref = useRef(null)
  const was = useRef(playing)
  const [mode, setMode] = useState(playing ? 'plays' : 'rests')
  // Before the page is drawn, and before Animated Icons takes the motion away (useDisplaySettings).
  useLayoutEffect(() => {
    if (was.current === playing) return
    was.current = playing
    if (!playing && ref.current) notePoses(ref.current)
    setMode(playing ? 'plays' : 'stops')
  }, [playing])
  const cell = mode === 'stops'
    ? { className: 'icon-preview-cell lands stops', 'data-landed': '' }
    : { className: `icon-preview-cell icon-set-preview-cell${mode === 'plays' ? ' plays' : ''}` }
  return { ref, cell }
}
