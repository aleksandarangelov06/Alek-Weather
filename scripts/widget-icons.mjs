import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const GLYPHS = 'src/components/weatherGlyphs.jsx'
const BOLT = 'src/components/stormBolt.js'
// The phone's widgets and the watch app each keep a copy.
const OUTS = ['android/app/src/main/res/drawable-nodpi', 'android/wear/src/main/res/drawable-nodpi']
// 48dp at xxxhdpi. The largest widget icon is 44dp.
const SIZE = 192

// The 3D renders the glyphs import, as PNG: the SVG renderer here may not read WebP.
const ART = {}
const asUrl = (png) => `data:image/png;base64,${png.toString('base64')}`
for (const [, name, file] of fs.readFileSync(GLYPHS, 'utf8').matchAll(/^import (\w+) from '\.\.\/assets\/([\w/-]+\.webp)\?inline'/gm)) {
  ART[name] = asUrl(await sharp(`src/assets/${file}`).png().toBuffer())
}
const fogBarShaded = asUrl(await sharp('src/assets/icons/fog-bar.webp').ensureAlpha().linear([0.74, 0.79, 0.93, 1], [0, 0, 0, 0]).png().toBuffer())

function jsxToSvg(body) {
  return body
    .replace(/<(?:Cloud)?Art name="(\w+)"/g, (_, name) => {
      if (!ART[name]) throw new Error(`no picture for ${name}`)
      return `<image preserveAspectRatio="none" href="${ART[name]}"`
    })
    .replace(/\{`\$\{u\}-(\w+)`\}/g, '"u-$1"')
    .replace(/\{`url\(#\$\{u\}-(\w+)\)`\}/g, '"url(#u-$1)"')
    .replace(/var\(--[\w-]+,\s*(#[0-9A-Fa-f]+)\)/g, '$1')
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
    .replace(/className=/g, 'class=')
    .replace(
      /\b(stopColor|stopOpacity|strokeWidth|strokeLinecap|strokeLinejoin|fillRule|clipRule|fillOpacity|strokeOpacity|strokeMiterlimit)=/g,
      (_, a) => a.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) + '=',
    )
    .replace(/=\{([\d.]+)\}/g, '="$1"')
}

const wrap = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${SIZE}" height="${SIZE}" fill="none">${body}</svg>`

const svgs = {}
const text = fs.readFileSync(GLYPHS, 'utf8')
const re = /export function (\w+)Glyph\((?:\{ u \})?\) \{\s*return \(\s*<>([\s\S]*?)<\/>\s*\)\s*\}/g
for (const m of text.matchAll(re)) {
  const name = m[1].charAt(0).toLowerCase() + m[1].slice(1)
  const body = jsxToSvg(m[2])
  if (/[{}]/.test(body.replace(/"[^"]*"/g, ''))) throw new Error(`unconverted JSX left in ${name}`)
  svgs[name] = body
}

// stormStrong: the storm cloud plus WeatherIcon's second bolt.
const bolt = fs.readFileSync(BOLT, 'utf8').match(/const STORM_BOLT = '([^']+)'/)?.[1]
if (!bolt || !svgs.storm) throw new Error('storm glyph or STORM_BOLT not found')
// Both bolts stand evenly under the cloud, as in the app (WeatherIcon.jsx, 05-current.css).
svgs.stormStrong = svgs.storm.replace('<g class="wi-part wi-part--hang">', '<g transform="translate(4.2 0)">') +
  '<g transform="translate(-1.2 4.4) scale(0.82)"><defs><linearGradient id="u-bolt2" x1="16.0347" y1="12.6133" x2="16.0347" y2="25.8114" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0.3542" stop-color="#FF9B49"/><stop offset="1" stop-color="#FF4E4B"/></linearGradient></defs>' +
  `<path d="${bolt}" fill="url(#u-bolt2)"/></g>`

// Where the drops sit when the icon is still, by order: [center x, center y, size], null for one left
// out. A thunderstorm has none. A widget's never move. Keep in step with "At rest" in 05-current.css.
const REST = {
  sunRain: [[9.8, 25.8, 6.4], [16.2, 27.6, 7.4], [22.6, 25.6, 6]],
  rainLight: [[12, 23.8, 6.6], [19.8, 25.6, 7.6]],
  rain: [[8.6, 23.8, 8], [15.8, 27.2, 9], [23, 23.6, 7.4]],
  rainHeavy: [[8.2, 23.8, 8.2], [15.6, 27.4, 9], [23, 23.8, 7.8]],
  moonRain: [[9.8, 25.8, 6.4], [16.2, 27.6, 7.4], [22.6, 25.6, 6]],
  drizzle: [[8.6, 24.2, 4.7], [15.8, 27, 5.2], [23, 24, 4.4]],
  mix: [[10.4, 25, 8.4]],
  storm: [],
  stormStrong: [],
}
const REST_FLAKES = {
  snow: { size: 0.78, shift: [[-1, -0.2], [0, 0.4], [1, -0.2]] },
  blizzard: { size: 0.78, shift: [[-1, -0.2], [0, 0.4], [1, -0.2]] },
  snowHeavy: { size: 0.72, shift: [[-0.6, -0.2], [-0.4, 0.4], [-0.2, -0.2], [0.2, 0.4], [0.4, -0.2], [0.6, 0.4]] },
}
const round = (v) => Math.round(v * 100) / 100

function restDrops(name, body) {
  let i = 0
  return body.replace(/(<g class="wi-part wi-part--drops">)([\s\S]*?)(\s*<g class="wi-part)/, (_, open, drops, next) => open +
    drops.replace(/<g class="wi-mote">.*?<\/g>/g, (drop) => {
      const spot = REST[name][i++]
      if (!spot) return ''
      const [x, y, size] = spot
      return drop.replace(/x="\S+" y="\S+" width="\S+" height="\S+" transform="[^"]*"/,
        `x="${round(x - size / 2)}" y="${round(y - size / 2)}" width="${size}" height="${size}"`)
    }) + next)
}

function restFlakes(name, body) {
  const { size, shift } = REST_FLAKES[name]
  let i = 0
  return body.replace(/x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"(?=[^>]*><\/g><\/g>|[^>]*\/><\/g><\/g>)/g, (_, x, y, w, h) => {
    const [dx, dy] = shift[i++]
    return `x="${round(+x + dx + (w * (1 - size)) / 2)}" y="${round(+y + dy + (h * (1 - size)) / 2)}" width="${round(w * size)}" height="${round(h * size)}"`
  })
}

for (const name of Object.keys(REST)) svgs[name] = restDrops(name, svgs[name])
for (const name of Object.keys(REST_FLAKES)) svgs[name] = restFlakes(name, svgs[name])

// Freezing rain is the rain icon with its outer drops frozen (FreezingGlyph.jsx).
let nth = 0
svgs.freezing = svgs.rain.replaceAll(ART.drop, () => (nth++ === 1 ? ART.drop : ART.iceDrop))

// White mist for dark surfaces, a shaded one for the rest.
svgs.fogBright = svgs.fog
svgs.fog = svgs.fog.replaceAll(ART.fogBar, fogBarShaded)

for (const out of OUTS) fs.mkdirSync(out, { recursive: true })
for (const [name, body] of Object.entries(svgs)) {
  // Android resource names: lowercase and underscores only.
  const file = `wx_${name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())}.png`
  const png = await sharp(Buffer.from(wrap(body)), { density: 72 * (SIZE / 32) })
    .resize(SIZE, SIZE)
    .png({ compressionLevel: 9 })
    .toBuffer()
  for (const out of OUTS) fs.writeFileSync(path.join(out, file), png)
  console.log('wrote', file)
}
