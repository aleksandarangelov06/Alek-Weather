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
// Its drops are bigger, as in 05-current.css.
svgs.stormStrong = svgs.storm.replaceAll('scale(1.08)', 'scale(1.23)') +
  '<g transform="translate(-5.4 4.4) scale(0.82)"><defs><linearGradient id="u-bolt2" x1="16.0347" y1="12.6133" x2="16.0347" y2="25.8114" gradientUnits="userSpaceOnUse">' +
  '<stop offset="0.3542" stop-color="#FF9B49"/><stop offset="1" stop-color="#FF4E4B"/></linearGradient></defs>' +
  `<path d="${bolt}" fill="url(#u-bolt2)"/></g>`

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
