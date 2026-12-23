import sharp from 'sharp'
import { PLATES } from './logo.mjs'

const RES = 'android/app/src/main/res'
const FG = 432 // 108dp at xxxhdpi: the adaptive icon's full canvas
const PREVIEW = 96 // Theme page tile, 48 CSS px at 2x

const ICONS = [
  { id: 'sky',   plate: PLATES.sky, fg: `${RES}/mipmap-xxxhdpi/ic_launcher_foreground.png` },
  { id: 'night', plate: PLATES.night, fg: `${RES}/mipmap-xxxhdpi/ic_launcher_foreground_night.png` },
  { id: 'dark',  plate: PLATES.dark, fg: `${RES}/mipmap-xxxhdpi/ic_launcher_foreground.png` },
]
const VISIBLE = Math.round((FG * 72) / 108)
const inset = Math.round((FG - VISIBLE) / 2)
const circle = Buffer.from(
  `<svg width="${PREVIEW}" height="${PREVIEW}"><circle cx="${PREVIEW / 2}" cy="${PREVIEW / 2}" r="${PREVIEW / 2}"/></svg>`,
)
for (const icon of ICONS) {
  const [top, bottom] = icon.plate
  const full = await sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${FG}" height="${FG}"><linearGradient id="p" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><rect width="${FG}" height="${FG}" fill="url(#p)"/></svg>`,
  ))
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
