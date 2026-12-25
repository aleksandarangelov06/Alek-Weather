import cloud from '../assets/clouds/cloud.webp?inline'
import puff from '../assets/clouds/puff.webp?inline'
import storm from '../assets/clouds/storm.webp?inline'
import stormPuff from '../assets/clouds/storm-puff.webp?inline'
import lit from '../assets/clouds/lit.webp?inline'
import cloudHeavy from '../assets/icons/cloud-heavy.webp?inline'
import puffHeavy from '../assets/icons/puff-heavy.webp?inline'
import sunRays from '../assets/icons/sun-rays.webp?inline'
import sunCore from '../assets/icons/sun-core.webp?inline'
import moon from '../assets/icons/moon.webp?inline'
import snowflake from '../assets/icons/snowflake.webp?inline'
import flake from '../assets/icons/flake.webp?inline'
import fogBar from '../assets/icons/fog-bar.webp?inline'
import therm from '../assets/icons/therm.webp?inline'

// 3D renders, all but the drops and the bolts (scripts/icon-renders.py makes those in
// assets/icons). They're inlined so they come with the icon, and so the launch screen's saved
// copies (bootWeather.js) can carry them.
const ART = {
  cloud, puff, storm, stormPuff, lit, cloudHeavy, puffHeavy,
  sunRays, sunCore, moon, snowflake, flake, fogBar, therm,
}

function Art({ name, ...box }) {
  return <image href={ART[name]} preserveAspectRatio="none" {...box} />
}

const DARK_CLOUDS = new Set(['storm', 'stormPuff', 'lit', 'cloudHeavy', 'puffHeavy'])

// The clouds and what's as pale as them, which the page's theme shades.
function CloudArt(props) {
  return <Art className={DARK_CLOUDS.has(props.name) ? 'wi-cloud wi-cloud--dark' : 'wi-cloud'} {...props} />
}

export function SunGlyph() {
  return (
    <>
      <g className="wi-part wi-part--rays">
      <Art name="sunRays" x="0.73" y="1.39" width="29.6" height="29.6" />
      </g>
      <g className="wi-part wi-part--core">
      <Art name="sunCore" x="0.73" y="1.39" width="29.6" height="29.6" />
      </g>
    </>
  )
}

export function MoonGlyph() {
  return (
    <>
      <g className="wi-part wi-part--body">
      <Art name="moon" x="0.4" y="0.8" width="31.2" height="31.2" />
      </g>
    </>
  )
}

export function SunSmallGlyph() {
  return (
    <>
      <g className="wi-part wi-part--rays">
      <Art name="sunRays" x="0.98" y="3.44" width="26.8" height="26.8" />
      </g>
      <g className="wi-part wi-part--core">
      <Art name="sunCore" x="0.98" y="3.44" width="26.8" height="26.8" />
      </g>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="13.66" y="18.79" width="6.42" height="6.42" />
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="8.67" y="16.55" width="21.64" height="14.12" />
      </g>
    </>
  )
}

export function SunCloudGlyph() {
  return (
    <>
      <g className="wi-part wi-part--rays">
      <Art name="sunRays" x="1.14" y="3.26" width="22" height="22" />
      </g>
      <g className="wi-part wi-part--core">
      <Art name="sunCore" x="1.14" y="3.26" width="22" height="22" />
      </g>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.22" y="14.6" width="8.56" height="8.56" />
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="11.52" width="28.78" height="18.78" />
      </g>
    </>
  )
}

export function CloudGlyph() {
  return (
    <>
      <g transform="translate(0 5)">
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
      </g>
    </>
  )
}

export function SunRainGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--rays">
      <Art name="sunRays" x="0.97" y="1.26" width="17" height="17" />
      </g>
      <g className="wi-part wi-part--core">
      <Art name="sunCore" x="0.97" y="1.26" width="17" height="17" />
      </g>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.23" y="6.39" width="8.58" height="8.58" />
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(9.4 25.8) scale(1.12)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(16 26.6) scale(1.12)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(22.6 25.8) scale(1.12)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="3.31" width="28.88" height="18.84" />
      </g>
    </>
  )
}

export function RainGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(9.4 24.4) scale(1.2)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(16 25.6) scale(1.2)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(22.6 24.4) scale(1.2)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Slight rain: the rain cloud with two smaller drops.
export function RainLightGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(12.6 24) scale(1)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(19.6 24.8) scale(1)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Heavy rain: a darker cloud with four longer drops.
export function RainHeavyGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puffHeavy" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(7.3 24.2) scale(1.2)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(13.1 26) scale(1.2)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(18.9 24.2) scale(1.2)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(24.7 26) scale(1.2)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloudHeavy" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

export function SnowGlyph() {
  return (
    <>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.76" y="4.36" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--caps">
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="3.1" y="20.9" width="7.8" height="7.8" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="10.9" y="22.9" width="8.2" height="8.2" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="19.3" y="21.1" width="7.4" height="7.4" /></g></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="2.01" y="1.62" width="28.74" height="18.75" />
      </g>
    </>
  )
}

export function SnowflakeGlyph() {
  return (
    <>
      <g className="wi-part wi-part--body">
      <Art name="snowflake" x="1.73" y="0.8" width="30" height="30" />
      </g>
    </>
  )
}

export function StormGlyph({ u }) {
  return (
    <>
      <defs>
        <linearGradient id={`${u}-g3`} x1="16.0347" y1="12.6133" x2="16.0347" y2="25.8114" gradientUnits="userSpaceOnUse"><stop offset="0.3542" stopColor="#FF9B49"/><stop offset="1" stopColor="#FF4E4B"/></linearGradient>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(5.8 24.4) scale(1.08)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(10.4 27) scale(1.08)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(21.8 24.4) scale(1.08)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote"><path d="M0 -3.9C0.5 -3.9 2.35 -0.6 2.35 1.05A2.35 2.35 0 0 1 -2.35 1.05C-2.35 -0.6 -0.5 -3.9 0 -3.9Z" transform="translate(26 27) scale(1.08)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--mist">
      <CloudArt name="stormPuff" x="8.96" y="5" width="7.42" height="7.42" />
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="storm" x="1.54" y="1.49" width="28.84" height="18.82" />
      </g>
      <g className="wi-part wi-part--glow" opacity="0">
      <CloudArt name="lit" x="1.54" y="1.49" width="28.84" height="18.82" />
      </g>
      <g className="wi-part wi-part--hang">
      <g className="wi-part wi-part--bolt">
      <path d="M19.5424 19.6248L14.6898 26.9037C14.4703 27.233 13.957 27.0776 13.957 26.6818L13.9569 21.4029C13.9569 21.182 13.7778 21.0029 13.5569 21.0029H12.6787C12.3645 21.0029 12.173 20.6573 12.3395 20.3909L16.2178 14.1856C16.4308 13.8448 16.957 13.9957 16.957 14.3976V18.6029C16.957 18.8238 17.1361 19.0029 17.357 19.0029H19.2096C19.5291 19.0029 19.7196 19.3589 19.5424 19.6248Z" fill={`url(#${u}-g3)`} />
      </g>
      </g>
    </>
  )
}

export function ThermGlyph() {
  return (
    <>
      <g className="wi-part wi-part--body">
      <Art name="therm" x="-2.5" y="-2.5" width="37" height="37" />
      </g>
    </>
  )
}

export function FogGlyph() {
  return (
    <>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
      <g className="wi-part wi-part--bars">
      <g className="wi-mote"><CloudArt name="fogBar" x="3.4" y="12.9" width="20" height="20" /></g>
      <g className="wi-mote"><CloudArt name="fogBar" x="9.4" y="17" width="20" height="20" /></g>
      </g>
    </>
  )
}
