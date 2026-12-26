// One streak of rain, drawn at every size: soft across, faint at the tail and brightest just
// above its rounded lower end, as a falling drop blurs in a photo.
const STREAK_W = 16, STREAK_H = 128
export function makeStreakSprite([r, g, b]) {
  const c = document.createElement('canvas')
  c.width = STREAK_W
  c.height = STREAK_H
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(STREAK_W, STREAK_H)
  for (let y = 0; y < STREAK_H; y++) {
    const t = (y + 0.5) / STREAK_H
    const along = t < 0.86 ? Math.pow(t / 0.86, 1.7) : Math.cos((t - 0.86) / 0.14 * Math.PI / 2)
    for (let x = 0; x < STREAK_W; x++) {
      const off = ((x + 0.5) / STREAK_W - 0.5) * 2
      const i = (y * STREAK_W + x) * 4
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b
      img.data[i + 3] = Math.round(255 * along * Math.exp(-off * off * 4.5) * (1 - off * off))
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}
