import { useId } from 'react'
import {
  SunGlyph, MoonGlyph, SunSmallGlyph, SunCloudGlyph, CloudGlyph,
  SunRainGlyph, RainGlyph, RainLightGlyph, RainHeavyGlyph, RainSteadyGlyph, SnowGlyph, SnowLightGlyph, SnowHeavyGlyph, SnowflakeGlyph, StormGlyph, ThermGlyph, FogGlyph,
  MoonCloudGlyph, MoonRainGlyph, DrizzleGlyph, MixGlyph, SleetGlyph, HailGlyph, BlizzardGlyph, HazeGlyph, HazeNightGlyph, WindGlyph,
} from './weatherGlyphs'
import { FreezingGlyph } from './FreezingGlyph'
import { STORM_BOLT } from './stormBolt'
import { LineGlyph } from './lineGlyphs'
import { SantaHat } from './SantaHat'
import { useIconSet } from '../utils/iconSet'

const GLYPHS = {
  sun: SunGlyph,
  moon: MoonGlyph,
  sunSmall: SunSmallGlyph,
  sunCloud: SunCloudGlyph,
  cloud: CloudGlyph,
  sunRain: SunRainGlyph,
  rain: RainGlyph,
  rainLight: RainLightGlyph,
  rainHeavy: RainHeavyGlyph,
  rainSteady: RainSteadyGlyph,
  freezing: FreezingGlyph,
  snow: SnowGlyph,
  snowLight: SnowLightGlyph,
  snowHeavy: SnowHeavyGlyph,
  snowflake: SnowflakeGlyph,
  storm: StormGlyph,
  therm: ThermGlyph,
  fog: FogGlyph,
  moonCloud: MoonCloudGlyph,
  moonRain: MoonRainGlyph,
  drizzle: DrizzleGlyph,
  mix: MixGlyph,
  sleet: SleetGlyph,
  hail: HailGlyph,
  blizzard: BlizzardGlyph,
  haze: HazeGlyph,
  hazeNight: HazeNightGlyph,
  wind: WindGlyph,
}

function SecondBolt({ u }) {
  return (
    <g transform="translate(-1.2 4.4) scale(0.82)">
      <defs>
        <linearGradient id={`${u}-bolt2`} x1="16.0347" y1="12.6133" x2="16.0347" y2="25.8114" gradientUnits="userSpaceOnUse">
          <stop offset="0.3542" stopColor="#FF9B49" />
          <stop offset="1" stopColor="#FF4E4B" />
        </linearGradient>
      </defs>
      <g className="wi-part wi-part--hang wi-part--hang-second">
        <g className="wi-part wi-part--bolt">
          <path d={STORM_BOLT} fill={`url(#${u}-bolt2)`} />
        </g>
      </g>
    </g>
  )
}

// Intensity variants also carry their family's class, so the family's colors
// and motion apply to them too.
const FAMILY = {
  rainLight: 'rain', rainHeavy: 'rain', rainSteady: 'rain', freezing: 'rain', drizzle: 'rain',
  snowLight: 'snow', snowHeavy: 'snow', blizzard: 'snow',
  moonCloud: 'sunCloud', moonRain: 'sunRain', haze: 'fog', hazeNight: 'fog', wind: 'fog',
}

/** `hat` puts a Santa hat on it, for Christmas Day in the daily forecast. */
export function WeatherIcon({ id, alt = '', className = '', hat = false }) {
  const u = useId().replace(/:/g, '')
  const iconSet = useIconSet()
  const extra = className && ` ${className}`

  const line = iconSet === 'line'
  const strong = id === 'stormStrong'
  const Glyph = GLYPHS[strong ? 'storm' : id]
  if (!Glyph) return null

  return (
    <svg
      className={`weather-icon${line ? ' weather-icon-line' : ''} weather-icon--${id}${FAMILY[id] ? ` weather-icon--${FAMILY[id]}` : ''}${extra}`} viewBox="0 0 32 32" fill="none"
      role="img" aria-label={alt || undefined} aria-hidden={alt ? undefined : true}
      style={{ width: '1em', height: '1em', verticalAlign: 'middle', overflow: hat ? 'visible' : undefined }}
    >
      {line ? <LineGlyph id={id} /> : <><Glyph u={u} />{strong && <SecondBolt u={u} />}</>}
      {hat && <SantaHat id={id} line={line} />}
    </svg>
  )
}
