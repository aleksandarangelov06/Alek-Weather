import sharp from 'sharp'

const RES = 'android/app/src/main/res'
const FG = 432 // 108dp at xxxhdpi: the adaptive icon's full canvas
const PREVIEW = 96 // Theme page tile, 48 CSS px at 2x

const ICONS = [
  { id: 'sky',   plate: '#4AA8E8', fg: `${RES}/mipmap-xxxhdpi/ic_launcher_foreground.png` },
  { id: 'night', plate: '#0E1A33', fg: `${RES}/mipmap-xxxhdpi/ic_launcher_foreground.png` },
  { id: 'dark',  plate: '#1C1C1E', fg: `${RES}/mipmap-xxxhdpi/ic_launcher_foreground.png` },
]
const VISIBLE = Math.round((FG * 72) / 108)
const inset = Math.round((FG - VISIBLE) / 2)
const circle = Buffer.from(
  `<svg width="${PREVIEW}" height="${PREVIEW}"><circle cx="${PREVIEW / 2}" cy="${PREVIEW / 2}" r="${PREVIEW / 2}"/></svg>`,
)
for (const icon of ICONS) {
  const full = await sharp({ create: { width: FG, height: FG, channels: 4, background: icon.plate } })
    .composite([{ input: icon.fg }])
    .png().toBuffer()
  await sharp(full)
    .extract({ left: inset, top: inset, width: VISIBLE, height: VISIBLE })
    .resize(PREVIEW, PREVIEW)
    .composite([{ input: circle, blend: 'dest-in' }])
    .png({ compressionLevel: 9 })
    .toFile(`public/app-icons/${icon.id}.png`)
}
console.log('launcher icon previews written')
