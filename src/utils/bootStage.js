let template = null

export function keepBootStage() {
  const stage = document.querySelector('#boot .boot-stage')
  if (!stage) return
  template = stage.cloneNode(true)
  for (const slide of template.querySelectorAll('.boot-slide')) slide.style.removeProperty('animation')
}

export function startBootCycle(stage) {
  return window.alekBootCycle?.(stage) ?? false
}

export function liftNativeBoot() {
  try { window.AndroidBoot?.lift() } catch { /* an older APK */ }
}

export function rememberBootLook() {
  try { window.alekBootLook?.() } catch { /* boot-sky.js didn't load */ }
}

export function cloneBootStage() {
  return template ? template.cloneNode(true) : null
}
