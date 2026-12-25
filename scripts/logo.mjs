// Draws the logo, once, from the same 3D parts as the app's partly cloudy icon (SunCloudGlyph
// in weatherGlyphs.jsx), and writes every file that shows it: the pictures in public/, the
// Android and Wear launcher icons, and the Android launch screen's logo.
//     node scripts/logo.mjs
// index.html holds the parts themselves (.boot-slide--logo), as they move there; this
// script writes that slide too, between its two comments.
import fs from 'node:fs'
import sharp from 'sharp'

const PLATES = {
  sky: ['#1E6BB8', '#6BB8F0'],
  night: ['#0A1130', '#2B3A78'],
  dark: ['#15181F', '#15181F'],
}

const FILES = {
  rays: 'icons/sun-rays', core: 'icons/sun-core', moon: 'icons/moon', puff: 'clouds/puff', cloud: 'clouds/cloud',
}
// The SVG renderer here can't read WebP.
const PNG = {}
for (const [name, file] of Object.entries(FILES)) {
  PNG[name] = `data:image/png;base64,${(await sharp(`src/assets/${file}.webp`).png().toBuffer()).toString('base64')}`
}

// The art's own units are the icon's: a 32 square. SunCloudGlyph's boxes, x y width height.
const SUN = [1.14, 3.26, 22, 22]
const CLOUDS = { puff: [8.22, 14.6, 8.56, 8.56], cloud: [1.58, 11.52, 28.78, 18.78] }
const MOON = [4, 1.8, 17, 17]
// The middle of what shows, and its width. The moon reaches higher than the sun.
const MIDDLE = { sun: [15.97, 17], moon: [15.97, 16.5] }
const WIDE = 28.8

const image = (name, [x, y, w, h], href = PNG[name]) =>
  `<image href="${href}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"/>`
const light = (moon) => (moon ? image('moon', MOON) : image('rays', SUN) + image('core', SUN))
const clouds = Object.entries(CLOUDS).map(([name, box]) => image(name, box)).join('')

/** `body` in a `size` square, the art's width taking up `fill` of it. */
function placed(body, { moon = false, fill, size, before = '' }) {
  const scale = (size * fill) / WIDE
  const [x, y] = MIDDLE[moon ? 'moon' : 'sun']
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${before}
    <g transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(${-x} ${-y})">${body}</g></svg>`
}
const plate = ([a, b]) =>
  `<linearGradient id="sky" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><rect width="100%" height="100%" fill="url(#sky)"/>`

// Drawn large, then shrunk: the renderer is rough at small sizes.
const draw = async (body, { size, ...rest }) => {
  const big = await sharp(Buffer.from(placed(body, { size: 1024, ...rest })), { unlimited: true }).png().toBuffer()
  return sharp(big).resize(size, size, { kernel: 'lanczos3' })
}
const art = (o) => draw(light(o.moon) + clouds, o)

// One flat color, for Android's themed icons, which take only the shape and paint it in
// the wallpaper's color. A gap stands in for the shading between the sun and the cloud, and
// the two rays the cloud half covers are left out, as they'd be stubs.
const STUBS = '<circle cx="20.6" cy="10.8" r="2.3" fill="#000"/><circle cx="3.7" cy="17.8" r="2.3" fill="#000"/>'
const mono = (o) => draw(`<defs>
  <filter id="white" color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
  <filter id="wide" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="0.6"/><feComponentTransfer><feFuncA type="linear" slope="12" intercept="-0.5"/></feComponentTransfer></filter>
  <mask id="gap" maskUnits="userSpaceOnUse" x="-8" y="-8" width="48" height="48"><rect x="-8" y="-8" width="48" height="48" fill="#fff"/><g filter="url(#wide)">${clouds}</g>${o.moon ? '' : STUBS}</mask></defs>
  <g mask="url(#gap)"><g filter="url(#white)">${light(o.moon)}</g></g><g filter="url(#white)">${clouds}</g>`, o)

const png = { compressionLevel: 9 }
const LOGO = 0.9
const ICON = 0.74
const sky = plate(PLATES.sky)

// ---- The web's ----
await (await art({ fill: LOGO, size: 512 })).webp({ quality: 90 }).toFile('public/logo.webp')
await (await art({ moon: true, fill: LOGO, size: 512 })).webp({ quality: 90 }).toFile('public/logo-night.webp')
for (const size of [64, 192, 512]) await (await art({ fill: ICON, size, before: sky })).png(png).toFile(`public/pwa-${size}x${size}.png`)
await (await art({ fill: ICON, size: 180, before: sky })).png(png).toFile('public/apple-touch-icon-180x180.png')
// Smaller, so the rays and the cloud stay inside the circle a launcher crops to.
await (await art({ fill: 0.7, size: 512, before: sky })).png(png).toFile('public/maskable-icon-512x512.png')

// On a light tab strip the cloud gets a soft edge so it doesn't dissolve into white.
const tab = await (await art({ fill: 0.98, size: 128 })).webp({ quality: 90 }).toBuffer()
fs.writeFileSync('public/favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <!-- Written by scripts/logo.mjs. -->
  <style>image { filter: drop-shadow(0 0 2px #6b7690); } @media (prefers-color-scheme: dark) { image { filter: none; } }</style>
  <image href="data:image/webp;base64,${tab.toString('base64')}" width="128" height="128"/>
</svg>
`)
// An .ico is a small header in front of a PNG.
const ico = await (await art({ fill: 0.98, size: 48 })).png(png).toBuffer()
const head = Buffer.alloc(22)
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4) // an icon, one picture
head[6] = 48; head[7] = 48
head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12)
head.writeUInt32LE(ico.length, 14); head.writeUInt32LE(22, 18)
fs.writeFileSync('public/favicon.ico', Buffer.concat([head, ico]))

// ---- The launch screen's ----
const RES = 'android/app/src/main/res'
// As the weather icon sits in its box (32 units across), at 136dp on the densest screens.
const still = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="1088" height="1088">${light(false)}${clouds}</svg>`
await sharp(await sharp(Buffer.from(still), { unlimited: true }).png().toBuffer()).resize(544, 544)
  .webp({ quality: 92 }).toFile(`${RES}/drawable-nodpi/boot_logo.webp`)

const webp = (name) => `data:image/webp;base64,${fs.readFileSync(`src/assets/${FILES[name]}.webp`).toString('base64')}`
const part = (cls, viewBox, body) => `          <svg class="${cls}" viewBox="${viewBox}" focusable="false">${body}</svg>`
const slide = [
  part('boot-rays', '0 0 1 1', image('rays', [0, 0, 1, 1], webp('rays'))),
  part('boot-core', '0 0 1 1', image('core', [0, 0, 1, 1], webp('core'))),
  part('boot-cloud', '0 0 32 32', Object.entries(CLOUDS).map(([name, box]) => image(name, box, webp(name))).join('')),
].join('\n')
const page = fs.readFileSync('index.html', 'utf8')
const marks = /(<!-- logo: written by scripts\/logo\.mjs -->\n)[\s\S]*?(\n *<!-- \/logo -->)/
if (!marks.test(page)) throw new Error('index.html: the logo\'s comments are missing')
fs.writeFileSync('index.html', page.replace(marks, (_, a, b) => a + slide + b))

// ---- Android's launcher icons ----
// 108dp at xxxhdpi, the adaptive icon's full canvas, of which a launcher shows the middle 72dp.
const FG = 432
const VISIBLE = (FG * 72) / 108
const fg = { fill: (0.7 * VISIBLE) / FG, size: FG }
const FOREGROUND = {
  ic_launcher_foreground: await art(fg),
  ic_launcher_foreground_night: await art({ ...fg, moon: true }),
  ic_launcher_monochrome: await mono(fg),
  ic_launcher_monochrome_night: await mono({ ...fg, moon: true }),
}
const drawn = {}
for (const [name, picture] of Object.entries(FOREGROUND)) {
  drawn[name] = await picture.png(png).toBuffer()
  fs.writeFileSync(`${RES}/mipmap-xxxhdpi/${name}.png`, drawn[name])
}
fs.writeFileSync('android/wear/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png', drawn.ic_launcher_foreground)

// The three in Settings, as a round launcher shows them: 48 CSS px at 2x.
const PREVIEW = 96
const circle = Buffer.from(`<svg width="${PREVIEW}" height="${PREVIEW}"><circle cx="${PREVIEW / 2}" cy="${PREVIEW / 2}" r="${PREVIEW / 2}"/></svg>`)
for (const [id, colors] of Object.entries(PLATES)) {
  const full = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${FG}" height="${FG}">${plate(colors)}</svg>`))
    .composite([{ input: drawn[id === 'night' ? 'ic_launcher_foreground_night' : 'ic_launcher_foreground'] }]).png().toBuffer()
  const inset = (FG - VISIBLE) / 2
  const small = await sharp(full).extract({ left: inset, top: inset, width: VISIBLE, height: VISIBLE }).png().toBuffer()
  await sharp(small).resize(PREVIEW, PREVIEW).composite([{ input: circle, blend: 'dest-in' }]).png(png).toFile(`public/app-icons/${id}.png`)
}
console.log('logo written')
