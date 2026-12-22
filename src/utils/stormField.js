// The made-up storm the radar card shows while it loads: how hard it "rains" at a
// point, and the bands that draws, as filled contours like a real radar's.
// Units are the backdrop sketch's own (a 400 x 220 card), centred on the location.

// The storm cells repeat over a tile this size, so one is always on its way in.
const TILE_W = 460
const TILE_H = 320
// Which way the weather goes, in units a second.
const DRIFT_X = 26
const DRIFT_Y = -7

// x, y in the tile; length and width; tilt; strength. The first three overlap into one
// long squall line, the others are showers ahead of it and behind.
const CELLS = [
  [-70, -28, 46, 27, 0.95, 0.78],
  [-34, 22, 52, 25, 0.8, 0.86],
  [6, 72, 40, 24, 0.6, 0.66],
  [104, -58, 34, 19, -0.7, 0.72],
  [168, 34, 17, 12, 0.4, 0.62],
].map(([x, y, len, wid, tilt, amp]) => ({
  x, y, amp, cos: Math.cos(tilt), sin: Math.sin(tilt), a: 1 / (2 * len * len), b: 1 / (2 * wid * wid),
}))

// Light rain to the core. Each band is drawn over the last, so they deepen inward.
export const STORM_LEVELS = [0.2, 0.42, 0.72, 1.02, 1.26]

const wrap = (d, size) => d - size * Math.round(d / size)

function hash(x, y) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

// Smooth noise, 0 to 1.
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const top = hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u
  const bottom = hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u
  return top * (1 - v) + bottom * v
}

export function stormAt(px, py, t) {
  // Everything rides along with the drift; the noise also slides through the storm,
  // so its edges bulge and fray and its cores swell and fade as it goes.
  let x = px - DRIFT_X * t
  let y = py - DRIFT_Y * t
  const wx = noise(x / 34 + t * 0.16, y / 34) - 0.5
  const wy = noise(x / 34 + 40, y / 34 - t * 0.14) - 0.5
  const texture = noise(x / 24 - t * 0.22, y / 24 + t * 0.12 + 90)
  x += wx * 44
  y += wy * 44
  let sum = 0
  for (const c of CELLS) {
    const dx = wrap(x - c.x, TILE_W), dy = wrap(y - c.y, TILE_H)
    const along = dx * c.cos + dy * c.sin
    const across = dy * c.cos - dx * c.sin
    sum += c.amp * Math.exp(-along * along * c.a - across * across * c.b)
  }
  return sum * (0.68 + 0.64 * texture)
}

// Adds everywhere the grid is at or over `level` to the path, the edge set between the
// grid's points where the value crosses it (marching squares, filled).
export function traceBand(path, grid, cols, rows, step, level) {
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c
      const v = [grid[i], grid[i + 1], grid[i + cols + 1], grid[i + cols]]
      if (v[0] < level && v[1] < level && v[2] < level && v[3] < level) continue
      const x = c * step, y = r * step
      const at = [[x, y], [x + step, y], [x + step, y + step], [x, y + step]]
      let started = false
      const add = (ax, ay) => {
        if (started) path.lineTo(ax, ay)
        else { path.moveTo(ax, ay); started = true }
      }
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4
        if (v[k] >= level) add(at[k][0], at[k][1])
        if ((v[k] >= level) !== (v[n] >= level)) {
          const f = (level - v[k]) / (v[n] - v[k])
          add(at[k][0] + (at[n][0] - at[k][0]) * f, at[k][1] + (at[n][1] - at[k][1]) * f)
        }
      }
      path.closePath()
    }
  }
}
