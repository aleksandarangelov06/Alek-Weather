import { useCallback, useMemo, useState } from 'react'
import { usePersistentSetting, onByDefault } from './usePersistentSetting'
import { loadJSON } from '../app/launch'
import { loadHiddenTiles, loadTileOrder, saveHiddenTiles, saveTileOrder } from '../utils/detailTiles'

// The forecast's cards (phone styles): their order, which are off the page, and the
// order and visibility of the tiles inside Details.

const BLOCK_ORDER_KEY = 'alek-weather-block-order'
export const REMOVABLE_BLOCKS = ['today', 'totals']
const HIDDEN_BLOCKS_KEY = 'alek-weather-hidden-blocks'
// 'overview' was the Weather insight card, retired for the Briefing: dropped from saved layouts.
const RETIRED_BLOCKS = ['overview']
const DEFAULT_BLOCK_ORDER = ['today', 'storm', 'nowcast', 'totals', 'hourly', 'daily', 'radar', 'details']
const SHOW_TODAY_KEY = 'alek-weather-show-today'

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

// The 'today' block was At a Glance; it's now the Briefing card. Once, put it back on and
// at the top, since a layout that hid or buried At a Glance says nothing about this card.
// After that, hiding and reordering it stick as usual.
const BRIEFING_MOVED_KEY = 'alek-weather-briefing-moved'
;(() => {
  try {
    if (localStorage.getItem(BRIEFING_MOVED_KEY)) return
    const order = JSON.parse(localStorage.getItem(BLOCK_ORDER_KEY) ?? 'null')
    if (Array.isArray(order)) {
      localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(['today', ...order.filter(id => id !== 'today')]))
    }
    localStorage.removeItem(SHOW_TODAY_KEY)
    localStorage.setItem(BRIEFING_MOVED_KEY, '1')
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
  const [showToday, changeShowToday] = usePersistentSetting(SHOW_TODAY_KEY, onByDefault)
  const [hiddenBlocks, setHiddenBlocks] = useState(() => {
    const saved = loadJSON(HIDDEN_BLOCKS_KEY)
    return Array.isArray(saved) ? saved : []
  })

  // A row dropped onto another (see ReorderList).
  const moveBlock = (id, overId) => {
    setBlockOrder(prev => {
      const next = arrayMove(prev, prev.indexOf(id), prev.indexOf(overId))
      localStorage.setItem(BLOCK_ORDER_KEY, JSON.stringify(next))
      return next
    })
  }

  const isBlockShown = (id) => (!REMOVABLE_BLOCKS.includes(id) ? true
    : id === 'today' ? showToday
    : !hiddenBlocks.includes(id))

  const setBlockShown = (id, shown) => {
    if (id === 'today') { changeShowToday(shown); return }
    setHiddenBlocks(prev => {
      const next = shown ? prev.filter(b => b !== id) : [...prev.filter(b => b !== id), id]
      localStorage.setItem(HIDDEN_BLOCKS_KEY, JSON.stringify(next))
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
    blockOrder, moveBlock, isBlockShown, setBlockShown,
    tileOrder, changeTileOrder, hiddenTiles, changeHiddenTiles, shownTiles,
  }
}
