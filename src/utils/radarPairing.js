// Automatic's frames: one station's scans, each paired with the national mosaic from about the
// same time, so the map can draw either one depending on the zoom.

const AUTO_PAIR_MS = 8 * 60 * 1000

// The mosaic comes out later than the station's own scans. A scan newer than every mosaic takes
// the latest one, up to this old, rather than showing a single station on a zoomed-out map.
const AUTO_LATE_MS = 25 * 60 * 1000

export function pairAutoFrames(nexrad, mrms) {
  const oldest = mrms.length ? mrms[0].time * 1000 - AUTO_PAIR_MS : -Infinity
  const latest = mrms[mrms.length - 1]
  return nexrad.filter(f => f.time * 1000 >= oldest).map(f => {
    let best = null
    for (const m of mrms) {
      const gap = Math.abs(m.time - f.time) * 1000
      const reach = m === latest && f.time > m.time ? AUTO_LATE_MS : AUTO_PAIR_MS
      if (gap <= reach && (!best || gap < best.gap)) best = { m, gap }
    }
    return { ...f, src: 'auto', range: best?.m.range ?? null, mosaicTime: best?.m.time ?? null }
  })
}

export const drawnSrc = (frame, hd) =>
  frame.src !== 'auto' ? frame.src : (hd || !frame.range ? 'nexrad' : 'mrms')

/** When the radar on the map is from: the mosaic's own time while an Automatic frame draws it. */
export const drawnTime = (frame, hd) =>
  frame.src === 'auto' && drawnSrc(frame, hd) === 'mrms' ? frame.mosaicTime : frame.time
