// Draws the logo, once, and writes every file that shows it: the SVGs in public/, and
// the Android and Wear launcher foregrounds. Then run `npm run generate-pwa-assets` and
// `node scripts/launcher-icons.mjs` for the PNGs made from those.
//
// Two places redraw the same art by hand, because it moves there: the launch screen in
// index.html (.boot-slide--logo) and BootArt.kt. Change them with this.
import fs from 'node:fs'
import sharp from 'sharp'

// The art's own units. Its middle is at 250,232; the cloud covers the sun's lower right.
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315]
  .map(d => `<rect x="-11" y="-152" width="22" height="48" rx="11" transform="rotate(${d})"/>`).join('')
const CLOUD_AT = 'translate(115 135.5) scale(10.5)'
// The cloud is the same day and night. The moon sits higher than the sun, clear of it.
const MOON_AT = 'translate(190 170) scale(1.09)'
const SUN_AT = 'translate(204 200) scale(0.911)'
const CLOUD_BODY = 'M27.29 9.56c-3.557-3.467-9.248-3.407-12.715.15a9 9 0 0 0-2.02 3.208.268.268 0 0 1-.399.129 6 6 0 0 0-.988-.532A6.47 6.47 0 0 0 2 18.397c0 1.523.531 2.926 1.413 4.038A6.5 6.5 0 0 0 8.593 25h12.715a8.39 8.39 0 0 0 6.844-3.527c2.725-3.567 2.435-8.697-.862-11.914'
// Microsoft's Fluent Emoji cloud (the fluentui-emoji package), inlined as vector paths so
// every platform shows this one and not its own emoji.
const CLOUD = `<path fill="url(#cloud-a)" d="M12.26 17.644a4.04 4.04 0 1 0 0-8.08 4.04 4.04 0 0 0 0 8.08"/><path fill="url(#cloud-b)" d="M12.26 17.644a4.04 4.04 0 1 0 0-8.08 4.04 4.04 0 0 0 0 8.08"/><g filter="url(#cloud-h)"><path fill="#d5d4da" d="M27.29 9.56c-3.557-3.467-9.248-3.407-12.715.15a9 9 0 0 0-2.02 3.208.268.268 0 0 1-.399.129 6 6 0 0 0-.988-.532A6.47 6.47 0 0 0 2 18.397c0 1.523.531 2.926 1.413 4.038A6.5 6.5 0 0 0 8.593 25h12.715a8.39 8.39 0 0 0 6.844-3.527c2.725-3.567 2.435-8.697-.862-11.914"/><path fill="url(#cloud-g)" d="M27.29 9.56c-3.557-3.467-9.248-3.407-12.715.15a9 9 0 0 0-2.02 3.208.268.268 0 0 1-.399.129 6 6 0 0 0-.988-.532A6.47 6.47 0 0 0 2 18.397c0 1.523.531 2.926 1.413 4.038A6.5 6.5 0 0 0 8.593 25h12.715a8.39 8.39 0 0 0 6.844-3.527c2.725-3.567 2.435-8.697-.862-11.914"/></g><path fill="url(#cloud-c)" d="M27.29 9.56c-3.557-3.467-9.248-3.407-12.715.15a9 9 0 0 0-2.02 3.208.268.268 0 0 1-.399.129 6 6 0 0 0-.988-.532A6.47 6.47 0 0 0 2 18.397c0 1.523.531 2.926 1.413 4.038A6.5 6.5 0 0 0 8.593 25h12.715a8.39 8.39 0 0 0 6.844-3.527c2.725-3.567 2.435-8.697-.862-11.914"/><path fill="url(#cloud-d)" d="M27.29 9.56c-3.557-3.467-9.248-3.407-12.715.15a9 9 0 0 0-2.02 3.208.268.268 0 0 1-.399.129 6 6 0 0 0-.988-.532A6.47 6.47 0 0 0 2 18.397c0 1.523.531 2.926 1.413 4.038A6.5 6.5 0 0 0 8.593 25h12.715a8.39 8.39 0 0 0 6.844-3.527c2.725-3.567 2.435-8.697-.862-11.914"/><path fill="url(#cloud-e)" d="M27.29 9.56c-3.557-3.467-9.248-3.407-12.715.15a9 9 0 0 0-2.02 3.208.268.268 0 0 1-.399.129 6 6 0 0 0-.988-.532A6.47 6.47 0 0 0 2 18.397c0 1.523.531 2.926 1.413 4.038A6.5 6.5 0 0 0 8.593 25h12.715a8.39 8.39 0 0 0 6.844-3.527c2.725-3.567 2.435-8.697-.862-11.914"/><path fill="url(#cloud-f)" d="M27.29 9.56c-3.557-3.467-9.248-3.407-12.715.15a9 9 0 0 0-2.02 3.208.268.268 0 0 1-.399.129 6 6 0 0 0-.988-.532A6.47 6.47 0 0 0 2 18.397c0 1.523.531 2.926 1.413 4.038A6.5 6.5 0 0 0 8.593 25h12.715a8.39 8.39 0 0 0 6.844-3.527c2.725-3.567 2.435-8.697-.862-11.914"/><defs><radialGradient id="cloud-a" cx="0" cy="0" r="1" gradientTransform="rotate(187.537 7.257 5.601)scale(5.54446)" gradientUnits="userSpaceOnUse"><stop offset=".309" stop-color="#e8e8e9"/><stop offset="1" stop-color="#d2d2d2"/></radialGradient><radialGradient id="cloud-b" cx="0" cy="0" r="1" gradientTransform="rotate(218.758 8.678 4.4)scale(3.0099 2.75776)" gradientUnits="userSpaceOnUse"><stop stop-color="#cdcdce"/><stop offset="1" stop-color="#cdcdce" stop-opacity="0"/></radialGradient><radialGradient id="cloud-c" cx="0" cy="0" r="1" gradientTransform="rotate(136.5 10.583 11.787)scale(11.1541 11.965)" gradientUnits="userSpaceOnUse"><stop offset=".179" stop-color="#fcfbfe"/><stop offset="1" stop-color="#fcfbfe" stop-opacity="0"/></radialGradient><radialGradient id="cloud-d" cx="0" cy="0" r="1" gradientTransform="rotate(144.444 1.551 10.052)scale(6.84295 7.17037)" gradientUnits="userSpaceOnUse"><stop stop-color="#fcfbfe"/><stop offset="1" stop-color="#fcfbfe" stop-opacity="0"/></radialGradient><radialGradient id="cloud-e" cx="0" cy="0" r="1" gradientTransform="rotate(166.654 11.702 9.208)scale(23.8577 18.7887)" gradientUnits="userSpaceOnUse"><stop offset=".815" stop-color="#ceccd7" stop-opacity="0"/><stop offset="1" stop-color="#ceccd7"/></radialGradient><radialGradient id="cloud-f" cx="0" cy="0" r="1" gradientTransform="rotate(-46.79 32.892 6.486)scale(6.46347 8.91976)" gradientUnits="userSpaceOnUse"><stop stop-color="#d0c9ee"/><stop offset="1" stop-color="#d0c9ee" stop-opacity="0"/></radialGradient><linearGradient id="cloud-g" x1="18.86" x2="18.86" y1="24.032" y2="16.519" gradientUnits="userSpaceOnUse"><stop stop-color="#ded7fa"/><stop offset="1" stop-color="#ded7fa" stop-opacity="0"/></linearGradient><filter id="cloud-h" width="28" height="19" x="2" y="6" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feColorMatrix in="SourceAlpha" result="hardAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"/><feOffset dy="-1"/><feGaussianBlur stdDeviation="1"/><feComposite in2="hardAlpha" k2="-1" k3="1" operator="arithmetic"/><feColorMatrix values="0 0 0 0 0.815686 0 0 0 0 0.784314 0 0 0 0 0.956863 0 0 0 1 0"/><feBlend in2="shape" result="effect1_innerShadow_18_14985"/></filter></defs>`

export const PLATES = {
  sky: ['#1E6BB8', '#6BB8F0'],
  night: ['#0A1130', '#2B3A78'],
  dark: ['#15181F', '#15181F'],
}

const stops = (...s) => s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')

/** The logo's defs and shapes, `scale`d about the middle of a `size` square. */
export function art({ moon = false, glow = true, scale = 1, size = 512, edge = false }) {
  const [x, y, r, ...ball] = moon
    ? [0.35, 0.35, 0.65, [0, '#FFFFFF'], [0.5, '#D4E6FF'], [1, '#8ABAED']]
    : [0.38, 0.38, 0.62, [0, '#FFF9C4'], [0.45, '#FFD600'], [1, '#F57C00']]
  return `<defs>
    <radialGradient id="ball" cx="${x}" cy="${y}" r="${r}">${stops(...ball)}</radialGradient>${glow ? `
    <filter id="glow" x="-0.3" y="-0.3" width="1.6" height="1.6"><feGaussianBlur stdDeviation="${moon ? 12 : 10}" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` : ''}${moon ? `
    <mask id="crescent" maskUnits="userSpaceOnUse" x="-160" y="-160" width="320" height="320"><rect x="-160" y="-160" width="320" height="320" fill="#fff"/><circle cx="46.9" cy="-41.2" r="76.9" fill="#000"/></mask>` : ''}
  </defs>
  <g transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(-250 -232)">
    <g transform="${moon ? MOON_AT : SUN_AT}">
      ${moon ? '' : `<g fill="#FFAB00">${RAYS}</g>`}
      <g${glow ? ' filter="url(#glow)"' : ''}><circle r="90" fill="url(#ball)"${moon ? ' mask="url(#crescent)"' : ''}/></g>
    </g>
    <g transform="${CLOUD_AT}">${edge ? `<path class="cloud-edge" d="${CLOUD_BODY}" fill="none" stroke="#9AA3B2" stroke-width="1.4"/>` : ''}${CLOUD}</g>
  </g>`
}

// One flat color, for Android's themed icons, which take only the shape and paint it in
// the wallpaper's color. A gap stands in for the shading between the sun and the cloud.
export function mono({ moon = false, scale = 1, size = 512, color = '#fff' }) {
  const cloud = `<path d="${CLOUD_BODY}"/><circle cx="12.26" cy="13.604" r="4.04"/>`
  // Only the rays that clear the cloud, so none is left as a stub.
  const rays = [0, 45, 270, 315]
    .map(d => `<rect x="-12" y="-152" width="24" height="46" rx="12" transform="rotate(${d})"/>`).join('')
  return `<defs>
    <mask id="gap" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><g transform="${CLOUD_AT}" fill="#000" stroke="#000" stroke-width="3.2">${cloud}</g></mask>
    <mask id="bite" maskUnits="userSpaceOnUse" x="-160" y="-160" width="320" height="320"><rect x="-160" y="-160" width="320" height="320" fill="#fff"/>${moon ? '<circle cx="46.9" cy="-41.2" r="76.9" fill="#000"/>' : ''}</mask>
  </defs>
  <g fill="${color}" transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(-250 -232)">
    <g mask="url(#gap)"><g transform="${moon ? MOON_AT : SUN_AT}">${moon ? '' : rays}<circle r="90" mask="url(#bite)"/></g></g>
    <g transform="${CLOUD_AT}">${cloud}</g>
  </g>`
}

const svg = (body, size = 512, viewBox = `0 0 ${size} ${size}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">
  <!-- Written by scripts/logo.mjs. -->
  ${body}
</svg>
`
const plate = ([a, b]) =>
  `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops([0, a], [1, b])}</linearGradient></defs>
  <rect width="512" height="512" fill="url(#sky)"/>
  `

const files = {
  'logo-transparent': svg(art({ scale: 1.22 })),
  'logo-light-header': svg(art({ scale: 1.22, glow: false })),
  'logo-dark': svg(art({ scale: 1.22, moon: true })),
  'logo-dark-header': svg(art({ scale: 1.22, moon: true, glow: false })),
  'pwa-icon': svg(plate(PLATES.sky) + art({ scale: 1.08 })),
  // Smaller, so the rays and the cloud stay inside the circle a launcher crops to.
  'pwa-icon-maskable': svg(plate(PLATES.sky) + art({ scale: 0.95 })),
  // On a light tab strip the cloud gets a soft edge so it doesn't dissolve into white.
  favicon: svg('<style>@media (prefers-color-scheme: dark) { .cloud-edge { display: none; } }</style>\n  '
    + art({ scale: 1.34, glow: false, edge: true })),
}
for (const [name, body] of Object.entries(files)) fs.writeFileSync(`public/${name}.svg`, body)

// 108dp at xxxhdpi, the adaptive icon's full canvas, with the art inside its 66dp safe circle.
const FG = 432
const draw = (shapes, ...paths) => Promise.all(paths.map(p =>
  sharp(Buffer.from(svg(shapes, FG))).resize(FG, FG).png({ compressionLevel: 9 }).toFile(p)))
await draw(art({ scale: 0.62, size: FG }),
  'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png',
  'android/wear/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png')
await draw(art({ moon: true, scale: 0.62, size: FG }), 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground_night.png')
await draw(mono({ scale: 0.62, size: FG }), 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_monochrome.png')
await draw(mono({ moon: true, scale: 0.62, size: FG }), 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_monochrome_night.png')
console.log('logo written')
