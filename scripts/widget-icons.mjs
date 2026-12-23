import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const GLYPHS = 'src/components/weatherGlyphs.jsx'
const ICON = 'src/components/WeatherIcon.jsx'
// The phone's widgets and the watch app each keep a copy.
const OUTS = ['android/app/src/main/res/drawable-nodpi', 'android/wear/src/main/res/drawable-nodpi']
// 48dp at xxxhdpi. The largest widget icon is 44dp.
const SIZE = 192

// The rendered clouds, as PNG: the SVG renderer here may not read WebP.
const CLOUDS = {}
for (const [name, file] of Object.entries({ cloud: 'cloud', puff: 'puff', storm: 'storm', stormPuff: 'storm-puff', lit: 'lit' })) {
  const png = await sharp(`src/assets/clouds/${file}.webp`).png().toBuffer()
  CLOUDS[name] = `data:image/png;base64,${png.toString('base64')}`
}

function jsxToSvg(body) {
  return body
    .replace(/<CloudArt name="(\w+)"/g, (_, name) => `<image preserveAspectRatio="none" href="${CLOUDS[name]}"`)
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
const bolt = fs.readFileSync(ICON, 'utf8').match(/const STORM_BOLT = '([^']+)'/)?.[1]
if (!bolt || !svgs.storm) throw new Error('storm glyph or STORM_BOLT not found')
svgs.stormStrong = svgs.storm +
  '<g transform="translate(-6.4 1.5)"><defs><linearGradient id="u-bolt2" x1="16.0347" y1="12.6133" x2="16.0347" y2="25.8114" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0.3542" stop-color="#FF9B49"/><stop offset="1" stop-color="#FF4E4B"/></linearGradient></defs>' +
  `<path d="${bolt}" fill="url(#u-bolt2)" stroke="#FFE0B0" stroke-width="0.5" stroke-linejoin="round"/></g>`

// Brighter mist for dark surfaces.
svgs.fogBright = svgs.fog.replace('#E6E5F4', '#FFFFFF').replace('#AEADCC', '#D3D2E8')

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
