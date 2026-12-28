export function sceneFor(code) {
  if (code == null) return null
  if (code >= 95 && code <= 99) return 'storm'
  if (code === 65 || code === 82) return 'downpour'
  if ((code >= 51 && code <= 67) || code === 80 || code === 81) return 'rain'
  if ((code >= 68 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code === 45 || code === 48 || (code >= 4 && code <= 6)) return 'fog'
  if (code === 3) return 'overcast'
  if (code === 2) return 'partly'
  return null
}
