// The small map on an alert's page, for the full map to grow out of (AlertAreaMap).

const stills = new WeakMap() // its element -> { map, layer, bounds }

export const noteStill = (el, still) => { stills.set(el, { ...stills.get(el), ...still }) }

const MAX_ZOOM = 10
/** What the full map keeps clear: the sides, the button above, the panel below. */
export const FULL_ROOM = { side: 28, top: 84, foot: 170 }

/**
 * Where a picture has to end up for its area to lie just where the full map draws it: a scale,
 * and where its top left corner goes. `box` is the area in the picture, { x, y, width, height },
 * at `zoom`. Maps zoom in whole steps, as Leaflet fits them.
 */
export function pictureEnd(box, zoom, { width, height }) {
  const roomX = width - FULL_ROOM.side * 2
  const roomY = height - FULL_ROOM.top - FULL_ROOM.foot
  let to = MAX_ZOOM
  while (to > 0 && (box.width * 2 ** (to - zoom) > roomX || box.height * 2 ** (to - zoom) > roomY)) to--
  const scale = 2 ** (to - zoom)
  return {
    scale,
    x: width / 2 - (box.x + box.width / 2) * scale,
    y: FULL_ROOM.top + roomY / 2 - (box.y + box.height / 2) * scale,
  }
}

/** A copy of the small map in `card`, as { el, end }, or null if there's none drawn there. */
export function pictureOf(card, size) {
  const view = card?.querySelector?.('.alert-page-map-view')
  const { map, layer, bounds } = stills.get(view) ?? {}
  if (!map || !layer || !bounds?.isValid()) return null
  const el = view.cloneNode(true)
  try {
    // A map's drawing can only be read in the moment it's made.
    layer.getMaplibreMap().redraw()
    const from = view.querySelectorAll('canvas')
    el.querySelectorAll('canvas').forEach((c, i) => {
      c.width = from[i].width
      c.height = from[i].height
      c.getContext('2d').drawImage(from[i], 0, 0)
    })
  } catch { return null }
  el.className += ' alert-map-picture'
  el.setAttribute('aria-hidden', 'true')
  Object.assign(el.style, { width: `${view.offsetWidth}px`, height: `${view.offsetHeight}px` })
  const a = map.latLngToContainerPoint(bounds.getNorthWest())
  const b = map.latLngToContainerPoint(bounds.getSouthEast())
  return { el, end: pictureEnd({ x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }, map.getZoom(), size) }
}
