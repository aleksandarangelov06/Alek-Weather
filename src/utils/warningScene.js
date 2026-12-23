// Under a warning for right here, the sky is the warning's rather than the hourly forecast's:
// a forecast can have a clear, breezy hour where radar has a tornado. What the warning says
// (its wind, its hail, whether a tornado has been seen) sets how bad it looks, and never
// makes it look better than the forecast does.
const mph = (alert, key) => {
  const v = Number(/\d+/.exec(alert?.properties?.parameters?.[key]?.[0] ?? '')?.[0])
  return Number.isFinite(v) ? v : 0
}

// What each brings at the least: `gust` in mph, the rest 0 to 1.
const BRINGS = [
  [/tornado/i, { gust: 85, rain: 0.8, thunder: 1, dark: 1, fog: 0.22, funnel: 1 }],
  [/thunderstorm/i, { gust: 60, rain: 0.9, thunder: 1, dark: 1, fog: 0.3 }],
  [/hurricane|typhoon|extreme wind/i, { gust: 100, rain: 0.95, dark: 1, fog: 0.4 }],
  [/tropical storm/i, { gust: 60, rain: 0.8, dark: 0.9, fog: 0.35 }],
  [/flash flood/i, { gust: 25, rain: 1, dark: 0.9, fog: 0.35 }],
  [/snow squall/i, { gust: 45, snow: 0.95, dark: 0.7, fog: 0.75 }],
  [/dust storm/i, { gust: 58, dark: 0.7, fog: 0.85 }],
]

/**
 * How a tornado warning's tornado is known: 'ground' once it has been seen or is doing harm,
 * 'radar' while only radar shows it, or null when the warning doesn't say.
 */
export function tornadoSeen(alert) {
  if (!/tornado warning/i.test(alert?.properties?.event ?? '')) return null
  const said = alert.properties.parameters ?? {}
  const how = said.tornadoDetection?.[0] ?? ''
  if (/observed/i.test(how) || said.tornadoDamageThreat?.length) return 'ground'
  return /radar/i.test(how) ? 'radar' : null
}

/** `scene` (stormScene.js) as it is under `alert`, a warning in effect here. */
export function warningScene(scene, alert) {
  const event = alert?.properties?.event ?? ''
  // A watch is for what could happen: nothing of it is there to draw.
  if (!/warning$/i.test(event.trim())) return scene
  const least = BRINGS.find(([re]) => re.test(event))?.[1]
  const out = { ...scene, dark: 1, cloud: 1 }
  if (!least) return out
  for (const [key, v] of Object.entries(least)) out[key] = Math.max(out[key] ?? 0, v)
  out.gust = Math.max(out.gust, mph(alert, 'maxWindGust'))
  out.wind = Math.max(out.wind, out.gust * 0.6)
  if (least.funnel) {
    // Until it's known to be on the ground, the funnel hangs from the cloud.
    out.touch = tornadoSeen(alert) === 'ground' ? 1 : 0
  }
  return out
}
