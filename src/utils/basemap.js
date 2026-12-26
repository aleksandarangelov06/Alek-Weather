import { glideZoom } from './zoomGlide'

const OFM = 'https://tiles.openfreemap.org/styles'

export const BASEMAP_STYLE_LIGHT = `${OFM}/positron`
export const BASEMAP_STYLE_DARK  = `${OFM}/dark`
const MOVING_FADE_MS = 300

export const BASEMAP_ATTRIBUTION =
  'OpenFreeMap © OpenMapTiles Data from OpenStreetMap'

let libPromise = null
function loadMapLibre() {
  libPromise ??= Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
    import('@maplibre/maplibre-gl-leaflet'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]).then(([gl, worker, plugin]) => {
    gl.setWorkerUrl(worker.default)
    return plugin.maplibreGL
  }).catch((err) => {
    libPromise = null  // a failed chunk load (offline) gets retried by the next map
    throw err
  })
  return libPromise
}

function wantedStyle(el) {
  const scheme = getComputedStyle(el).getPropertyValue('--map-scheme').trim()
  return scheme === 'dark' ? BASEMAP_STYLE_DARK : BASEMAP_STYLE_LIGHT
}

// Keeps the GL map locked to the Leaflet layers over it (the radar, the pins). The plugin
// moves its box at once but leaves the drawing inside to MapLibre's next frame, so through
// every pan, fling and pinch the base map trailed the radar by a frame. Here each move is
// drawn as it's made, and the browser shows the two together.
function lockToMap(layer) {
  const { _transformGL: aim, _zoomStart: zoomStart } = layer
  layer._transformGL = function (gl) {
    aim.call(this, gl)
    gl.redraw()
  }
  layer._pinchZoom = function () { this._transformGL(this._glMap) }
  // Zooms come a frame at a time (glideZoom), so there's no transition to set up.
  layer._animateZoom = () => {}
  // The box holds still while zooming: settle a pan still waiting on the throttle first,
  // or the whole zoom would run that far off.
  layer._zoomStart = function (e) {
    this._update()
    zoomStart.call(this, e)
  }
  return layer
}

// Draws the base map at the size of the whole window even while the map is a small card, with
// the extra out of sight around it. Resizing a GL map stops the page and the graphics chip for
// several frames, just as the card starts to grow.
export function windowSized(L, layer) {
  const SPARE = 1.2 // the plugin's own margin, for pans to run into
  const SLIDE = 0.5 // how much of it a pan may use before the map is drawn again
  const room = (map) => {
    const size = map.getSize()
    return L.point(Math.max(size.x, window.innerWidth), Math.max(size.y, window.innerHeight)).multiplyBy(SPARE).round()
  }
  const place = (map) => {
    const spare = room(map).subtract(map.getSize()).divideBy(2)
    L.DomUtil.setPosition(layer._container, map.containerPointToLayerPoint([0, 0]).subtract(spare).round())
  }
  const { _initContainer: init, _update: update, _transformGL: aim, _resize: resize } = layer
  let aimed = null // the view last drawn, and the size of the map then
  layer._transformGL = function (gl) {
    aim.call(this, gl)
    aimed = { center: this._map.getCenter(), zoom: this._map.getZoom(), size: this._map.getSize(), at: this._map.containerPointToLayerPoint([0, 0]) }
  }
  // The card growing or shrinking about the spot it shows: the drawing is right as it is, and
  // doing it over took up the first frames of the radar opening.
  const onlyResized = (map) => aimed && !map.getSize().equals(aimed.size) && map.getZoom() === aimed.zoom
    && map.project(map.getCenter()).distanceTo(map.project(aimed.center)) < 1
  // Dragged a little way from there. The drawing slides along with the map and still covers it, so
  // it isn't made again for every few pixels.
  const stillCovers = (map) => {
    if (!aimed || map.getZoom() !== aimed.zoom || !map.getSize().equals(aimed.size)) return false
    const slid = map.containerPointToLayerPoint([0, 0]).subtract(aimed.at)
    const gone = map.project(map.getCenter()).subtract(map.project(aimed.center))
    const spare = room(map).subtract(map.getSize()).divideBy(2)
    return slid.distanceTo(gone) < 1 // not so once the map starts over somewhere else
      && Math.abs(slid.x) < spare.x * SLIDE && Math.abs(slid.y) < spare.y * SLIDE
  }
  layer.getSize = function () { return room(this._map) }
  layer._initContainer = function () {
    init.call(this)
    place(this._map)
  }
  layer._resize = function (e) {
    const { width, height } = this._container.style
    if (!room(this._map).equals([parseFloat(width), parseFloat(height)])) resize.call(this, e)
  }
  layer._update = function (e) {
    if (this._map && !this._zooming && onlyResized(this._map)) {
      aimed.size = this._map.getSize()
      this._offset = this._map.containerPointToLayerPoint([0, 0])
      place(this._map)
      return
    }
    if (e?.type === 'move' && this._map && !this._zooming && stillCovers(this._map)) return
    update.call(this, e)
    if (this._map && !this._zooming) place(this._map)
  }
  // The plugin took hold of its own _update as it was made, and calls that on every move: it
  // left the map hundreds of pixels off in the card once the radar had closed.
  layer._throttledUpdate = L.Util.throttle(layer._update, layer.options.updateInterval, layer)
  return layer
}

/** `grows`: the map opens from a card to the whole window (windowSized). */
export function addBasemap(L, map, onLayer, { grows = false } = {}) {
  let layer = null
  let gone = false
  let stopWatching = null
  glideZoom(map)

  loadMapLibre().then((maplibreGL) => {
    if (gone) return
    const probe = L.DomUtil.create('div', 'map-base-tiles')
    probe.hidden = true
    map.getContainer().appendChild(probe)

    let style = wantedStyle(probe)
    const made = lockToMap(maplibreGL({
      style,
      className: 'map-base-tiles',
      attribution: BASEMAP_ATTRIBUTION,
      // Leaflet owns every gesture; the GL map only draws.
      interactive: false,
      fadeDuration: 0,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      // Every frame, not every other: a fast fling outran the map's spare edge.
      updateInterval: 16,
    }))
    layer = (grows ? windowSized(L, made) : made).addTo(map)
    const gl = layer.getMaplibreMap()
    layer.isLoading = () => !gl.loaded()
    gl.on('idle', () => layer?.fire('load'))

    let unhookFade = null
    if (typeof gl._fadeDuration === 'number') {
      const moving = () => { gl._fadeDuration = MOVING_FADE_MS }
      const still = () => { gl._fadeDuration = 0 }
      map.on('movestart', moving)
      map.on('moveend', still)
      unhookFade = () => {
        map.off('movestart', moving)
        map.off('moveend', still)
      }
    }

    const restyle = () => {
      const next = wantedStyle(probe)
      if (next !== style) { style = next; gl.setStyle(next) }
    }
    const observer = new MutationObserver(restyle)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const app = map.getContainer().closest('.app')
    if (app) observer.observe(app, { attributes: true, attributeFilter: ['class'] })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', restyle)
    stopWatching = () => {
      observer.disconnect()
      media.removeEventListener('change', restyle)
      probe.remove()
      unhookFade?.()
    }

    onLayer?.(layer)
  // No basemap is survivable: the radar still draws on the card's background.
  }).catch(err => console.warn('Basemap unavailable:', err))

  return () => {
    gone = true
    stopWatching?.()
    if (layer) map.removeLayer(layer)
    layer = null
  }
}
