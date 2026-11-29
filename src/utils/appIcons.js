export const APP_ICONS = [
  { id: 'sky',   label: 'Sky',   src: '/app-icons/sky.png' },
  { id: 'night', label: 'Night', src: '/app-icons/night.png' },
  { id: 'dark',  label: 'Dark',  src: '/app-icons/dark.png' },
]

// Only inside the APK, and only one new enough to have the bridge.
export const canChooseAppIcon = () =>
  typeof window !== 'undefined' && typeof window.AndroidIcon?.set === 'function'

export function currentAppIcon() {
  try {
    return window.AndroidIcon?.current?.() || APP_ICONS[0].id
  } catch {
    return APP_ICONS[0].id
  }
}

export function setAppIcon(id) {
  try {
    return !!window.AndroidIcon?.set?.(id)
  } catch {
    return false
  }
}
