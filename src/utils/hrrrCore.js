import { isHailPixel, FORECAST_SNOW_DB, HAIL, HAIL_INDEX, RAIN, RAIN_STEPS, SNOW, SNOW_STEPS, rainIndex, snowIndex } from './radarColors'

export const T = 256 // source and screen tile size, CSS px

export const NODATA_DBZ = -20
const MIN_DBZ = SNOW_STEPS[0][0] // weaker than this nothing has a color

const IEM_RAMP =
  '00000085718f85728f86738d87758b87768b887789897987897a878a7b858b7d848b7e848c7f828d81808d82808e837e' +
  '8f847c8f857c90877b918879918979928b77938d759691539894579b975b9d9a60a09d64a3a068a5a36da8a671aaa976' +
  'adac7ab0af7eb2b283b7b88cbabb90bdbe94bfc199c2c49dc4c7a2c7caa6cacdaaccd0afd2d4b4cfd2b4c9ccb4c6c9b4' +
  'c3c7b4c0c4b4bdc1b4b9beb4b6bbb4b3b9b4b0b6b4adb3b4aab0b4a4abb4a0a8b49da5b49aa2b497a0b4949db4919ab4' +
  '949bb59098b48c95b38892b2808cb07c89af7886ae7483ac7080ab6c7daa6779a96376a85f73a75b70a6576da44f67a2' +
  '4b64a14761a0435e9f415b9e4361a24568a6486faa4a76ae4d7db24f84b6518bbb5699c3599fc75ba6cb5eadcf60b4d4' +
  '62bbd865c2dc67c9e06ad0e46fd6e868d6d759d6b352d6a24bd69043d67e3cd66d35d65b11d51811d11710cd1710c816' +
  '10c4160fbc150fb7140eb3140eaf130eab130da6120da2120d9e110c99110c95100c91100b880f0b840e0a800e0a7c0d' +
  '0a770d09730c096f0c096b0b08660b08620a095e09327308467d085b88076f9207849d0698a806adb205c1bd05d6c704' +
  'ead204ffe200ffd800ffd300ffce00ffc900ffc400ffc000ffbb00ffb600ffb100ffac00ffa700ffa200ff9900ff9400' +
  'ff8f00ff8a00ff8500ff8000ff0000f80000f10000ea0000e30000d50000cd0000c60000bf0000b80000b10000aa0000' +
  'a300009b00009400008d00007f0000780000710000fffffffff5ffffeaffffdfffffd4ffffc9ffffbeffffb3ffff9dff' +
  'ff92ffff75fffc6bfdf960faf656f7f34bf4f040f1ed36efea2bece720e9e10be3b200ffac00fca400f79b00f49300ef' +
  '8800ea8300e87900e27200dd6900db05ecf005ebf005eaf005dde005dce005dbe005cdd005ccd004bdc004bcc004bbc0' +
  '04aeb004adb0049ea0049da0049ca0038e90038d90038c90037e80037d80036f70036e70036d70025f60025e60024f50' +
  '024e50024d50023f40023e40023d40013030012f30012020011f20011e203a67b53a66b53a65b53a64b53a63b53a62b5'

export const idxToDbz = (i) => (i - 1) * 0.5 - 32

const RV_MIN = -10
const RV_RAMP =
  '6361591466635a1969665c1e6c685d246f6b5f29726e612e75706234787364397c75653e7f786744827b6949857d6a4e' +
  '88806c548b826d598e856f5e928871649e93756eaa9e7978b6a97e82c2b4828ccec08796d2c48ba0d6c88faadacc93b4' +
  'ded097be88ddeeff6cd1ebff51c5e8ff36bae5ff1baee2ff00a3e0ff009ad5ff0091caff0088bfff007fb4ff0077aaff' +
  '0070a3ff00699cff006295ff005b8eff005588ff005180ff004e78ff004a70ff004768ffffee00ffffe000ffffd200ff' +
  'ffc500ffffb700ffffaa00ffff9f00ffff9500ffff8b00ffff8100ffff4400fff23600ffe62800ffd91b00ffcd0d00ff' +
  'c10000ffa80000ff8f0000ff760000ff5d0000ffffaaffffff9fffffff95ffffff8bffffff81ffffff77ffffff6cffff' +
  'ff62ffffff58ffffff4effffffffffff'

const byte = (s, at) => parseInt(s.slice(at, at + 2), 16)

const IEM_RGB = Array.from({ length: 256 }, (_, i) => parseInt(IEM_RAMP.slice(i * 6, i * 6 + 6), 16))
const RGB_TO_IDX = new Map(IEM_RGB.map((c, i) => [c, i]))

// Index (0.5 dBZ steps) -> dBZ, with "nothing" standing in as NODATA_DBZ.
const IDX_DBZ = new Float32Array(256)
for (let i = 0; i < 256; i++) IDX_DBZ[i] = i === 0 ? NODATA_DBZ : idxToDbz(i)

function nearestIdx(c) {
  let best = 0
  let bestD = Infinity
  for (let i = 1; i < 256; i++) {
    const p = IEM_RGB[i]
    const dr = (p >> 16) - (c >> 16)
    const dg = ((p >> 8) & 255) - ((c >> 8) & 255)
    const db = (p & 255) - (c & 255)
    const d = dr * dr + dg * dg + db * db
    if (d < bestD) { bestD = d; best = i }
  }
  return best
}

export function decodePixels(px) {
  const out = new Uint8Array(T * T)
  let lastRgb = -1
  let lastIdx = 0
  let any = false
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    if (px[j + 3] < 128) continue
    const rgb = (px[j] << 16) | (px[j + 1] << 8) | px[j + 2]
    if (rgb !== lastRgb) {
      lastRgb = rgb
      lastIdx = RGB_TO_IDX.get(rgb)
      if (lastIdx === undefined) {
        lastIdx = nearestIdx(rgb)
        RGB_TO_IDX.set(rgb, lastIdx)
      }
    }
    out[i] = lastIdx
    if (lastIdx) any = true
  }
  return any ? out : null
}

// One quarter (qx, qy: 0 or 1) of a source tile, doubled to a full tile: the
// same ground as a missing tile one zoom finer, at half the detail.
export function quadrantOf(parent, qx, qy) {
  if (!parent) return null // the coarser tile is clear, so this part is too
  const out = new Uint8Array(T * T)
  const h = T / 2
  let any = false
  for (let y = 0; y < T; y++) {
    const row = (qy * h + (y >> 1)) * T + qx * h
    for (let x = 0; x < T; x++) {
      const v = parent[row + (x >> 1)]
      out[y * T + x] = v
      if (v) any = true
    }
  }
  return any ? out : null
}

// The data for each wanted source tile. One that failed to load is filled
// from the coarser tile above it (want[i].parent), so a failed download shows
// softer radar there instead of a hole; the drawing still counts as incomplete,
// so the tile keeps retrying for the full detail. canFetch skips the fallback
// while the server is standing down, rather than holding the drawing back.
// Null when every source failed and none could be filled.
export async function sourcesWithFallback(want, got, fetchTile, canFetch) {
  let usable = false
  const data = await Promise.all(got.map(async (g, i) => {
    if (g.status === 'fulfilled') { usable = true; return g.value }
    const p = want[i].parent
    if (!p || !canFetch(p.url)) return null
    try {
      const d = quadrantOf(await fetchTile(p.key, p.url), p.qx, p.qy)
      usable = true
      return d
    } catch {
      return null
    }
  }))
  return usable ? data : null
}

export function gaussian(sigma) {
  const r = Math.max(1, Math.ceil(sigma * 2.5))
  const k = new Float32Array(2 * r + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) sum += (k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)))
  for (let i = 0; i < k.length; i++) k[i] /= sum
  return k
}

function blur(f, w, h, k) {
  const r = (k.length - 1) >> 1
  const tmp = new Float32Array(f.length)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i
        s += f[row + xx] * k[i + r]
      }
      tmp[row + x] = s
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let i = -r; i <= r; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i
        s += tmp[yy * w + x] * k[i + r]
      }
      f[y * w + x] = s
    }
  }
}

// `kinds`: what is falling (decodeKinds), and the square of it this tile covers, { data, x, y, span },
// with `forecast` for the model's, whose snow is made up for being weak.
export function renderField({ gx, gy, span, bx, by, bw, bh, kernel }, sources, W, H, kinds = null) {
  const field = new Float32Array(bw * bh).fill(NODATA_DBZ)
  let hit = false
  for (const { tx, ty, data } of sources) {
    if (!data) continue
    const ox = tx * T - bx
    const oy = ty * T - by
    const x0 = Math.max(0, ox)
    const x1 = Math.min(bw, ox + T)
    for (let yy = Math.max(0, oy); yy < Math.min(bh, oy + T); yy++) {
      const s = (yy - oy) * T - ox
      const d = yy * bw
      for (let xx = x0; xx < x1; xx++) {
        const v = data[s + xx]
        if (v) { field[d + xx] = IDX_DBZ[v]; hit = true }
      }
    }
  }
  const snowDb = kinds?.forecast ? FORECAST_SNOW_DB : 0
  const least = MIN_DBZ - snowDb
  if (!hit) return null // nothing falling anywhere near: the tile stays clear

  blur(field, bw, bh, kernel)

  const out = new Uint8Array(W * H)
  let first = -1
  let last = -1

  const sx = span / W
  const sy = span / H
  const xi = new Int32Array(W)
  const xf = new Float32Array(W)
  for (let i = 0; i < W; i++) {
    const u = gx - bx + (i + 0.5) * sx - 0.5
    xi[i] = Math.floor(u)
    xf[i] = u - xi[i]
  }
  for (let j = 0; j < H; j++) {
    const v = gy - by + (j + 0.5) * sy - 0.5
    const y0 = Math.floor(v)
    const fy = v - y0
    const r0 = y0 * bw
    const o = j * W
    let any = false
    for (let i = 0; i < W; i++) {
      const k = r0 + xi[i]
      const fx = xf[i]
      const top = field[k] + (field[k + 1] - field[k]) * fx
      const bot = field[k + bw] + (field[k + bw + 1] - field[k + bw]) * fx
      const val = top + (bot - top) * fy
      if (val < least) continue
      let idx = rainIndex(val)
      if (kinds?.data) {
        const ku = kinds.x + ((i + 0.5) / W) * kinds.span
        const kv = kinds.y + ((j + 0.5) / H) * kinds.span
        if (shareOf(kinds.data, SNOW, ku, kv) > 0.5) idx = snowIndex(val + snowDb)
        else if (val >= RAIN_STEPS[0][0] && shareOf(kinds.data, HAIL, ku, kv) > 0.5) idx = HAIL_INDEX
      }
      out[o + i] = idx
      any = true
    }
    if (any) {
      if (first < 0) first = j
      last = j
    }
  }
  if (first < 0) return null
  return { y0: first, rows: last - first + 1, data: out.slice(first * W, (last + 1) * W) }
}

const RV_DBZ = Array.from({ length: RV_RAMP.length / 8 }, (_, k) => [
  (byte(RV_RAMP, k * 8) << 16) | (byte(RV_RAMP, k * 8 + 2) << 8) | byte(RV_RAMP, k * 8 + 4),
  RV_MIN + k,
])
// Its see-through rain colors: [alpha, dBZ].
const RV_FAINT = RV_DBZ.map(([, dbz], k) => [byte(RV_RAMP, k * 8 + 6), dbz]).filter(([a]) => a < 250)
const rvCache = new Map()

// One of RainViewer's colors as a drawn pixel's number (radarColors.js). It paints snow in blues
// of its own: more solid up to 10 dBZ, then darker.
function rvIndex(r, g, b, a) {
  // See-through ones are the weakest, and the more so the more they are. A canvas keeps their
  // color only roughly, enough to tell snow's blue from rain's tan.
  if (a < 250) {
    if (b > r) return snowIndex(a / 12.75 - 10)
    return rainIndex(RV_FAINT.reduce((x, y) => (Math.abs(y[0] - a) < Math.abs(x[0] - a) ? y : x))[1])
  }
  if (b >= 250 && r <= 207 && r < g) return snowIndex(g >= 159 ? 10 + (255 - g) / 6.4 : 25 + (159 - g) / 3.2)
  let best = 0
  let bestD = Infinity
  for (const [c, dbz] of RV_DBZ) {
    const d = ((c >> 16) - r) ** 2 + (((c >> 8) & 255) - g) ** 2 + ((c & 255) - b) ** 2
    if (d < bestD) { bestD = d; best = dbz }
  }
  return rainIndex(best)
}

/** A RainViewer tile's pixels as a drawn tile, like renderField's. */
export function readRainViewer(px, W, H) {
  const out = new Uint8Array(W * H)
  const all = new Uint32Array(px.buffer, px.byteOffset, W * H)
  let first = -1
  let last = -1
  for (let i = 0; i < out.length; i++) {
    const c = all[i]
    if (c >>> 24 === 0) continue
    let idx = rvCache.get(c)
    if (idx === undefined) {
      if (rvCache.size > 4000) rvCache.clear()
      rvCache.set(c, idx = rvIndex(c & 255, (c >> 8) & 255, (c >> 16) & 255, c >>> 24))
    }
    out[i] = idx
    if (first < 0) first = i
    last = i
  }
  if (first < 0) return null
  const y0 = Math.floor(first / W)
  const y1 = Math.floor(last / W) + 1
  return { y0, rows: y1 - y0, data: out.slice(y0 * W, y1 * W) }
}

/** A square of a drawn tile `W` wide, `size` across from (x, y), as a tile of its own. */
export function partOf(rec, W, { x, y, size }) {
  if (!rec) return rec // clear, or not in yet
  const out = new Uint8Array(T * T)
  const step = size / T
  let first = -1
  let last = -1
  for (let j = 0; j < T; j++) {
    const row = y + Math.floor(j * step) - rec.y0
    if (row < 0 || row >= rec.rows) continue
    for (let i = 0; i < T; i++) {
      const v = rec.data[row * W + x + Math.floor(i * step)]
      if (!v) continue
      out[j * T + i] = v
      if (first < 0) first = j
      last = j
    }
  }
  if (first < 0) return null
  return { y0: first, rows: last - first + 1, data: out.slice(first * T, (last + 1) * T) }
}

// What is falling where, off the two type maps: NOAA's mosaic, with a color a kind (snow grey,
// hail purple, the rest kinds of rain), and the forecast's, with rain in greens and snow in
// blues. Only drawn where something falls, so the rest takes after the nearest that is: the
// radar is smoothed out past it. Null for a tile with nothing on it.
export function decodeKinds(px, forecast) {
  const out = new Uint8Array(T * T)
  const far = new Uint16Array(T * T).fill(60000)
  let any = false
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    if (px[j + 3] < 128) continue
    const r = px[j], g = px[j + 1], b = px[j + 2]
    if (forecast) out[i] = b > g && g > r ? SNOW : RAIN
    else if (r > 180 && g > 180 && b > 180) out[i] = SNOW
    else out[i] = isHailPixel(r, g, b) ? HAIL : RAIN
    far[i] = 0
    any = true
  }
  if (!any) return null
  // Two sweeps, each pixel taking its nearer neighbor's kind. Hail doesn't spread.
  const from = (i, k, step) => {
    if (far[k] + step >= far[i]) return
    far[i] = far[k] + step
    out[i] = out[k] === HAIL ? RAIN : out[k]
  }
  for (let y = 0, i = 0; y < T; y++) {
    for (let x = 0; x < T; x++, i++) {
      if (x) from(i, i - 1, 2)
      if (y) from(i, i - T, 2)
      if (x && y) from(i, i - T - 1, 3)
      if (y && x < T - 1) from(i, i - T + 1, 3)
    }
  }
  for (let y = T - 1, i = T * T - 1; y >= 0; y--) {
    for (let x = T - 1; x >= 0; x--, i--) {
      if (x < T - 1) from(i, i + 1, 2)
      if (y < T - 1) from(i, i + T, 2)
      if (x < T - 1 && y < T - 1) from(i, i + T + 1, 3)
      if (y < T - 1 && x) from(i, i + T - 1, 3)
    }
  }
  return out
}

// How much of the four pixels around (u, v) is `kind`, so its edge comes out smooth.
function shareOf(kinds, kind, u, v) {
  const x = Math.max(0, Math.min(T - 1, u - 0.5)), y = Math.max(0, Math.min(T - 1, v - 0.5))
  const x0 = Math.min(T - 2, x | 0), y0 = Math.min(T - 2, y | 0)
  const fx = x - x0, fy = y - y0
  const k = y0 * T + x0
  return (kinds[k] === kind ? (1 - fx) * (1 - fy) : 0) + (kinds[k + 1] === kind ? fx * (1 - fy) : 0)
    + (kinds[k + T] === kind ? (1 - fx) * fy : 0) + (kinds[k + T + 1] === kind ? fx * fy : 0)
}
