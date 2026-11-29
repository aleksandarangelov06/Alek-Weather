function bridge() {
  return (typeof window !== 'undefined' && window.AndroidNotify) || null
}

export function getPermission() {
  const b = bridge()
  if (!b) return 'unsupported'
  try { return b.permission() } catch { return 'unsupported' }
}

export function requestPermission() {
  const b = bridge()
  if (!b) return Promise.resolve('unsupported')
  let current = 'default'
  try { current = b.permission() } catch { /* treat as default */ }
  // Already decided — nothing to prompt for.
  if (current === 'granted' || current === 'denied') return Promise.resolve(current)
  return new Promise((resolve) => {
    const onResult = (e) => {
      window.removeEventListener('aleknotifpermission', onResult)
      resolve(typeof e.detail === 'string' ? e.detail : getPermission())
    }
    window.addEventListener('aleknotifpermission', onResult)
    try {
      b.requestPermission()
    } catch {
      window.removeEventListener('aleknotifpermission', onResult)
      resolve('unsupported')
    }
  })
}

export function notificationPlace({ home, cities, location }) {
  return home ?? cities?.[0] ?? location ?? null
}

export function syncNotificationSettings({ enabled, types, location, unit, units }) {
  const b = bridge()
  if (!b) return
  try {
    b.syncSettings(JSON.stringify({
      enabled: Boolean(enabled),
      types: types ?? [],
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      unit: unit ?? 'F',
      name: location?.name ?? null,
      units: units ? { wind: units.wind, pressure: units.pressure } : null,
    }))
  } catch { /* older shell without the method */ }
}
