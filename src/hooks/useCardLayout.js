import { useCallback, useMemo, useState } from 'react'
import { loadJSON } from '../app/launch'
import { loadHiddenTiles, loadTileOrder, saveHiddenTiles, saveTileOrder } from '../utils/detailTiles'

// The forecast's cards (phone styles): their order, which are off the page, and the
// order and visibility of the tiles inside Details.

const BLOCK_ORDER_KEY = 'alek-weather-block-order'
// 'overview' was the Weather insight card, retired for the Briefing: dropped from saved layouts.
// So is 'totals', the rain and snow amounts: the rain card and the Storm Center cover them.
// The Briefing ('today') is now TodayLine, always right under the current weather, and a tile in Details.
const RETIRED_BLOCKS = ['overview', 'totals', 'today']
const DEFAULT_BLOCK_ORDER = ['hourly', 'storm', 'nowcast', 'daily', 'radar', 'details']

// The radar used to sit last, under Details. It now comes first of the two. Once, move it
// up in a saved layout that still has it below Details; after that, its place sticks.
const RADAR_UP_KEY = 'alek-weather-radar-up'
;(() => {
  try {
    if (localStorage.getItem(RADAR_UP_KEY)) return
    const order = JSON.parse(localStorage.getItem(BLOCK_ORDER_KEY) ?? 'null')
    if (Array.isArray(order) && order.indexOf('radar') > order.indexOf('details') && order.includes('details')) {
      const next = order.filter(id => id !== 'radar')
      next.splice(next.indexOf('details'), 0, 'radar')
      localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(next))
    }
    localStorage.setItem(RADAR_UP_KEY, '1')
  } catch { /* storage off */ }
})()

// The hours come right after the current weather, so the first screen answers most checks.
// Once, move them up in a saved layout too; after that, their place sticks.
const HOURLY_UP_KEY = 'alek-weather-hourly-up'
;(() => {
  try {
    if (localStorage.getItem(HOURLY_UP_KEY)) return
    const order = JSON.parse(localStorage.getItem(BLOCK_ORDER_KEY) ?? 'null')
    if (Array.isArray(order)) {
      localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(['hourly', ...order.filter(id => id !== 'hourly')]))
    }
    localStorage.setItem(HOURLY_UP_KEY, '1')
  } catch { /* storage off */ }
})()

// Moves the item at `from` to `to`, the rest shuffling up or down to make room.
function arrayMove(list, from, to) {
  const next = list.slice()
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}

// A saved order, with any card added since slotted in after the one it follows by default.
function loadBlockOrder() {
  const saved = loadJSON(BLOCK_ORDER_KEY)
  if (!saved) return DEFAULT_BLOCK_ORDER
  const order = saved.filter(id => !RETIRED_BLOCKS.includes(id))
  DEFAULT_BLOCK_ORDER.forEach((id, i) => {
    if (order.includes(id)) return
    const after = DEFAULT_BLOCK_ORDER.slice(0, i).reverse().find(p => order.includes(p))
    order.splice(after ? order.indexOf(after) + 1 : 0, 0, id)
  })
  return order
}

export function useCardLayout() {
  const [blockOrder, setBlockOrder] = useState(loadBlockOrder)

  // A row dropped onto another (see ReorderList).
  const moveBlock = (id, overId) => {
    setBlockOrder(prev => {
      const next = arrayMove(prev, prev.indexOf(id), prev.indexOf(overId))
      localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(next))
      return next
    })
  }

  // The Details card's tiles, in the order set in Settings > Detail tiles.
  const [tileOrder, setTileOrder] = useState(loadTileOrder)
  const changeTileOrder = useCallback((next) => {
    setTileOrder(next)
    saveTileOrder(next)
  }, [])
  const [hiddenTiles, setHiddenTiles] = useState(loadHiddenTiles)
  const changeHiddenTiles = useCallback((next) => {
    setHiddenTiles(next)
    saveHiddenTiles(next)
  }, [])
  const shownTiles = useMemo(() => tileOrder.filter((id) => !hiddenTiles.includes(id)), [tileOrder, hiddenTiles])

  return {
    blockOrder, moveBlock,
    tileOrder, changeTileOrder, hiddenTiles, changeHiddenTiles, shownTiles,
  }
}
