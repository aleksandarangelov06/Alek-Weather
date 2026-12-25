// The order of the tiles in the Details card (iOS and Android styles), set in
// Settings > Tiles > Details and kept on the device.

export const DEFAULT_TILE_ORDER = ['wear', 'activities', 'precip', 'storm', 'humidity', 'wind', 'pressure', 'visibility', 'sun', 'uv', 'aqi', 'averages']

const KEY = 'alek-weather-detail-tile-order'

// Every known tile once, in the saved order. A tile added in an update (missing from a
// saved order) goes in after the tile it follows by default, wherever that one is now
// (UV Index after Sun & Moon, which it was split from); ones since dropped are left out.
export function normalizeTileOrder(saved) {
  const out = []
  for (const id of Array.isArray(saved) ? saved : []) {
    if (DEFAULT_TILE_ORDER.includes(id) && !out.includes(id)) out.push(id)
  }
  DEFAULT_TILE_ORDER.forEach((id, i) => {
    if (out.includes(id)) return
    const before = DEFAULT_TILE_ORDER.slice(0, i).reverse().find((b) => out.includes(b))
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id)
  })
  return out
}

export const isDefaultTileOrder = (order) => order.every((id, i) => id === DEFAULT_TILE_ORDER[i])

export function loadTileOrder() {
  try { return normalizeTileOrder(JSON.parse(localStorage.getItem(KEY) ?? 'null')) } catch { return [...DEFAULT_TILE_ORDER] }
}

export function saveTileOrder(order) {
  try {
    if (isDefaultTileOrder(order)) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(order))
  } catch { /* storage off: the order lasts this visit */ }
}

// The tiles taken off the card. They keep their place in the order, so one put back
// returns where it was.
const HIDDEN_KEY = 'alek-weather-detail-tile-hidden'

export function loadHiddenTiles() {
  try {
    const saved = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id) => DEFAULT_TILE_ORDER.includes(id)) : []
  } catch { return [] }
}

export function saveHiddenTiles(hidden) {
  try {
    if (hidden.length) localStorage.setItem(HIDDEN_KEY, JSON.stringify(hidden))
    else localStorage.removeItem(HIDDEN_KEY)
  } catch { /* storage off: lasts this visit */ }
}

/** `order` with `id` moved to where `overId` is. */
export function moveTile(order, id, overId) {
  const from = order.indexOf(id), to = order.indexOf(overId)
  if (from < 0 || to < 0 || from === to) return order
  const next = [...order]
  next.splice(from, 1)
  next.splice(to, 0, id)
  return next
}
