let template = null

export function keepBootStage() {
  const stage = document.querySelector('#boot .boot-stage')
  if (!stage) return
  template = stage.cloneNode(true)
}

/** `reveal`: the forecast is behind it, so its words go first instead of fading over the forecast's. */
export function liftNativeBoot(reveal = false) {
  const boot = window.AndroidBoot
  try { reveal && boot?.reveal ? boot.reveal() : boot?.lift() } catch { /* an older APK */ }
}

const GONE_MAX_MS = 3000 // in case it never says so

/** Whether the native launch screen is in place: at first the app's icon is still turning into it. */
export function nativeBootSettled() {
  try { return window.AndroidBoot?.settled?.() ?? true } catch { return true }
}

/** Resolves once the native launch screen has faded out, after liftNativeBoot (MainActivity.kt). */
export function nativeBootGone() {
  return new Promise((gone) => {
    window.alekBootGone = gone
    setTimeout(gone, GONE_MAX_MS)
  })
}

/** How far into its loop the native launch screen's icon is, in ms; null when it's still. */
export function launchClock() {
  try {
    const ms = window.AndroidBoot?.clock?.() ?? -1
    return ms < 0 ? null : ms
  } catch { return null }
}

export function rememberBootLook() {
  try { window.alekBootLook?.() } catch { /* boot-sky.js didn't load */ }
}

export function cloneBootStage() {
  return template ? template.cloneNode(true) : null
}
