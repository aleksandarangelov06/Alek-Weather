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
import drop from '../assets/icons/drop.webp?inline'
import iceDrop from '../assets/icons/ice-drop.webp?inline'
import shard from '../assets/icons/shard.webp?inline'
import moonBehind from '../assets/icons/moon-behind.webp?inline'
import hailstone from '../assets/icons/hailstone.webp?inline'
import pellet from '../assets/icons/pellet.webp?inline'
import hazeBar from '../assets/icons/haze-bar.webp?inline'
import gust from '../assets/icons/gust.webp?inline'
import gustLow from '../assets/icons/gust-low.webp?inline'
import fogBar from '../assets/icons/fog-bar.webp?inline'
import therm from '../assets/icons/therm.webp?inline'

// 3D renders, all but the bolts and the drops' splashes (scripts/icon-renders.py makes those in
// assets/icons). They're inlined so they come with the icon, and so the launch screen's saved
// copies (bootWeather.js) can carry them.
const ART = {
  cloud, puff, storm, stormPuff, lit, cloudHeavy, puffHeavy,
  sunRays, sunCore, moon, snowflake, flake, drop, iceDrop, shard, fogBar, therm,
  moonBehind, hailstone, pellet, hazeBar, gust, gustLow,
}

export function Art({ name, ...box }) {
  return <image href={ART[name]} preserveAspectRatio="none" {...box} />
}

const DARK_CLOUDS = new Set(['storm', 'stormPuff', 'lit', 'cloudHeavy', 'puffHeavy'])

// The clouds and what's as pale as them, which the page's theme shades.
export function CloudArt(props) {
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
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(10 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(16 25.8) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(22 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(10 25.2) scale(0.84)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(16 25.8) scale(0.84)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(22 25.2) scale(0.84)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(10 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(16 25.8) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M0.9 0.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.2 1.4a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M3 2.5a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0" transform="translate(22 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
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
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(8.6 24) scale(1.02)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(15.8 26.8) scale(1.02)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(23 24) scale(1.02)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(8.6 24) scale(1.02)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(15.8 26.8) scale(1.02)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(23 24) scale(1.02)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(8.6 24) scale(1.02)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(15.8 26.8) scale(1.02)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M0.9 0.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.2 1.4a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M3 2.5a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0" transform="translate(23 24) scale(1.02)" fill={`url(#${u}-drop)`} /></g>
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
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(12.6 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(19.6 24.2) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(12.6 23.4) scale(0.8)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(19.6 24.2) scale(0.8)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(12.6 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(19.6 24.2) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Heavy rain: a darker cloud with six big drops.
export function RainHeavyGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puffHeavy" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(8.4 24.2) scale(1.22)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(15.6 27.2) scale(1.22)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(22.8 24.2) scale(1.22)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(8.4 24.2) scale(1.22)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(15.6 27.2) scale(1.22)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(22.8 24.2) scale(1.22)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(8.4 24.2) scale(1.22)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(15.6 27.2) scale(1.22)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M0.9 0.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.2 1.4a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M3 2.5a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0" transform="translate(22.8 24.2) scale(1.22)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloudHeavy" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Light rain that adds up over a day: the heavy cloud with many small drops.
export function RainSteadyGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puffHeavy" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(7.3 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(10.2 26.6) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(13.1 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(16 26.6) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(18.9 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(21.8 26.6) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(24.7 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(7.3 23.4) scale(0.8)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(10.2 26.6) scale(0.8)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(13.1 23.4) scale(0.8)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(16 26.6) scale(0.8)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(18.9 23.4) scale(0.8)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(21.8 26.6) scale(0.8)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(24.7 23.4) scale(0.8)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(7.3 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(10.2 26.6) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M0.9 0.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.2 1.4a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M3 2.5a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0" transform="translate(13.1 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.25 0.6a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M1.2 2.2a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(16 26.6) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 2.4a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.6 2.4a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0" transform="translate(18.9 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.55 2a0.65 0.65 0 1 0 1.3 0a0.65 0.65 0 1 0 -1.3 0M-0.05 0.2a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M1.8 2.4a0.7 0.7 0 1 0 1.4 0a0.7 0.7 0 1 0 -1.4 0" transform="translate(21.8 26.6) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.75 1.2a0.35 0.35 0 1 0 0.7 0a0.35 0.35 0 1 0 -0.7 0M-1.2 0.1a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0M0.65 0.8a0.35 0.35 0 1 0 0.7 0a0.35 0.35 0 1 0 -0.7 0M2 1.9a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0M2.9 0.7a0.3 0.3 0 1 0 0.6 0a0.3 0.3 0 1 0 -0.6 0" transform="translate(24.7 23.4) scale(0.8)" fill={`url(#${u}-drop)`} /></g>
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
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="5.2" y="20.8" width="8.4" height="8.4" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="11.8" y="22.8" width="8.8" height="8.8" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="18.8" y="20.9" width="8.2" height="8.2" /></g></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="2.01" y="1.62" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Slight snow: the same cloud with small flakes.
export function SnowLightGlyph() {
  return (
    <>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.76" y="4.36" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--caps">
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="5.1" y="21.3" width="5.8" height="5.8" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="12.2" y="23.4" width="6" height="6" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="19.6" y="21.6" width="5.6" height="5.6" /></g></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="2.01" y="1.62" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Heavy snow: the heavy rain's cloud with a thick fall of flakes.
export function SnowHeavyGlyph() {
  return (
    <>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puffHeavy" x="8.76" y="4.36" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--caps">
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="5.2" y="20.6" width="7.2" height="7.2" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="8.6" y="24.7" width="6.8" height="6.8" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="11.5" y="20.5" width="7" height="7" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="14.5" y="24.6" width="7.2" height="7.2" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="17.8" y="20.6" width="6.8" height="6.8" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="20.5" y="24.5" width="7" height="7" /></g></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloudHeavy" x="2.01" y="1.62" width="28.74" height="18.75" />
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
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(7.8 24.6) scale(0.9)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(15.6 27.4) scale(0.9)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(23.4 24.6) scale(0.9)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(7.8 24.6) scale(0.9)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(15.6 27.4) scale(0.9)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(23.4 24.6) scale(0.9)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(7.8 24.6) scale(0.9)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(15.6 27.4) scale(0.9)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M0.9 0.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.2 1.4a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M3 2.5a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0" transform="translate(23.4 24.6) scale(0.9)" fill={`url(#${u}-drop)`} /></g>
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

// Behind a cloud at night: the sun's icons with the moon in its place.
export function MoonCloudGlyph() {
  return (
    <>
      <g className="wi-part wi-part--moon">
      <Art name="moonBehind" x="1.2" y="0.8" width="21.4" height="21.4" />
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

export function MoonRainGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--moon">
      <Art name="moonBehind" x="0" y="-0.8" width="17" height="17" />
      </g>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.23" y="6.39" width="8.58" height="8.58" />
      </g>
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(10 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(16 25.8) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(22 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(10 25.2) scale(0.84)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(16 25.8) scale(0.84)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(22 25.2) scale(0.84)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(10 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(16 25.8) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M0.9 0.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.2 1.4a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M3 2.5a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0" transform="translate(22 25.2) scale(0.84)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="3.31" width="28.88" height="18.84" />
      </g>
    </>
  )
}

// Drizzle: the rain cloud with fine drops.
export function DrizzleGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(8.6 24) scale(0.6)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(15.8 26.8) scale(0.6)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(23 24) scale(0.6)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(8.6 24) scale(0.6)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(15.8 26.8) scale(0.6)" /></g>
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(23 24) scale(0.6)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(8.6 24) scale(0.6)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-3.8 1.3a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M-2.65 -0.2a0.75 0.75 0 1 0 1.5 0a0.75 0.75 0 1 0 -1.5 0" transform="translate(15.8 26.8) scale(0.6)" fill={`url(#${u}-drop)`} /></g>
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M0.9 0.1a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M2.2 1.4a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M3 2.5a0.4 0.4 0 1 0 0.8 0a0.4 0.4 0 1 0 -0.8 0" transform="translate(23 24) scale(0.6)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Rain and snow together: a drop and a flake.
export function MixGlyph({ u }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}-drop`} cx="0.68" cy="0.5" r="0.8"><stop stopColor="var(--wi-8DBEFF, #8DBEFF)"/><stop offset="0.5" stopColor="var(--wi-5590F8, #5590F8)"/><stop offset="1" stopColor="var(--wi-3565DC, #3565DC)"/></radialGradient>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--pools">
      <g className="wi-mote" opacity="0"><path d="M-2.2 3a2.2 0.65 0 1 0 4.4 0a2.2 0.65 0 1 0 -4.4 0" transform="translate(10.4 24.8) scale(1.08)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--drops">
      <g className="wi-mote"><Art name="drop" x="-3.8" y="-3.9" width="7.6" height="7.6" transform="translate(10.4 24.8) scale(1.08)" /></g>
      </g>
      <g className="wi-part wi-part--splashes">
      <g className="wi-mote" opacity="0"><path d="M-4 3.1h0M4 3.1h0M-2.9 2.3a0.6 0.6 0 1 0 1.2 0a0.6 0.6 0 1 0 -1.2 0M1.9 1.1a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0" transform="translate(10.4 24.8) scale(1.08)" fill={`url(#${u}-drop)`} /></g>
      </g>
      <g className="wi-part wi-part--caps">
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="16" y="21.4" width="9.4" height="9.4" /></g></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Sleet: beads of ice that bounce.
export function SleetGlyph() {
  return (
    <>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puff" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--pellets">
      <g className="wi-mote"><Art name="pellet" x="5.4" y="21.4" width="6.4" height="6.4" /></g>
      <g className="wi-mote"><Art name="pellet" x="12.5" y="24" width="6.8" height="6.8" /></g>
      <g className="wi-mote"><Art name="pellet" x="19.9" y="21.3" width="6.2" height="6.2" /></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloud" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// A blizzard: the heavy cloud, with snow driven sideways on the wind.
export function BlizzardGlyph({ u }) {
  return (
    <>
      <defs>
        <mask id={`${u}-gust1`} maskUnits="userSpaceOnUse" x="-4" y="-4" width="40" height="40"><path className="wi-draw" pathLength="1" stroke="#fff" strokeWidth="4" strokeLinecap="round" d="M3.3 23.8H16.5A2.8 2.8 0 1 1 13.7 27.1" /></mask>
      </defs>
      <g className="wi-part wi-part--puff">
      <CloudArt name="puffHeavy" x="8.33" y="4.24" width="8.55" height="8.55" />
      </g>
      <g className="wi-part wi-part--bars">
      <g className="wi-mote" mask={`url(#${u}-gust1)`}><Art name="gustLow" x="1.6" y="15.4" width="21" height="21" /></g>
      </g>
      <g className="wi-part wi-part--caps">
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="2" y="23.4" width="8.2" height="8.2" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="21.2" y="24" width="8.4" height="8.4" /></g></g>
      <g className="wi-mote"><g className="wi-sway"><CloudArt name="flake" x="18" y="18.4" width="7.4" height="7.4" /></g></g>
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="cloudHeavy" x="1.58" y="1.49" width="28.74" height="18.75" />
      </g>
    </>
  )
}

// Smoke, haze or dust: the sun, or the moon, dim behind tan bars.
export function HazeGlyph() {
  return (
    <>
      <g className="wi-part wi-part--core">
      <Art name="sunCore" x="4" y="0.4" width="24" height="24" />
      </g>
      <g className="wi-part wi-part--bars">
      <g className="wi-mote"><Art name="hazeBar" x="2" y="6.6" width="23" height="23" /></g>
      <g className="wi-mote"><Art name="hazeBar" x="7" y="11.6" width="23" height="23" /></g>
      <g className="wi-mote"><Art name="hazeBar" x="4" y="16.6" width="22" height="22" /></g>
      </g>
    </>
  )
}

export function HazeNightGlyph() {
  return (
    <>
      <g className="wi-part wi-part--moon">
      <Art name="moonBehind" x="6.4" y="1.4" width="19" height="19" />
      </g>
      <g className="wi-part wi-part--bars">
      <g className="wi-mote"><Art name="hazeBar" x="2" y="6.6" width="23" height="23" /></g>
      <g className="wi-mote"><Art name="hazeBar" x="7" y="11.6" width="23" height="23" /></g>
      <g className="wi-mote"><Art name="hazeBar" x="4" y="16.6" width="22" height="22" /></g>
      </g>
    </>
  )
}

// Windy: breaths of wind that curl over.
export function WindGlyph({ u }) {
  return (
    <>
      <defs>
        <mask id={`${u}-gust1`} maskUnits="userSpaceOnUse" x="-4" y="-4" width="40" height="40"><path className="wi-draw" pathLength="1" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" d="M6.5 15.6H22.9A3.5 3.5 0 1 0 19.4 11.5" /></mask>
        <mask id={`${u}-gust2`} maskUnits="userSpaceOnUse" x="-4" y="-4" width="40" height="40"><path className="wi-draw" pathLength="1" stroke="#fff" strokeWidth="4.4" strokeLinecap="round" d="M2.5 18.6H17.6A3.2 3.2 0 1 1 14.4 22.3" /></mask>
      </defs>
      <g className="wi-part wi-part--bars">
      <g className="wi-mote" mask={`url(#${u}-gust1)`}><Art name="gust" x="4.4" y="0" width="26" height="26" /></g>
      <g className="wi-mote" mask={`url(#${u}-gust2)`}><Art name="gustLow" x="0.6" y="9" width="24" height="24" /></g>
      </g>
    </>
  )
}

// Hail: the thunderstorm's cloud with round stones that come down hard and bounce high.
export function HailGlyph() {
  return (
    <>
      <g className="wi-part wi-part--pellets">
      <g className="wi-mote"><Art name="hailstone" x="4.3" y="19.9" width="7.6" height="7.6" /></g>
      <g className="wi-mote"><Art name="hailstone" x="11.9" y="23.2" width="8.2" height="8.2" /></g>
      <g className="wi-mote"><Art name="hailstone" x="20" y="19.7" width="7" height="7" /></g>
      </g>
      <g className="wi-part wi-part--puff">
      <CloudArt name="stormPuff" x="8.96" y="5" width="7.42" height="7.42" />
      </g>
      <g className="wi-part wi-part--body">
      <CloudArt name="storm" x="1.54" y="1.49" width="28.84" height="18.82" />
      </g>
    </>
  )
}
