import { CloudFog, CloudLightning, Flame, Haze, Snowflake, ThermometerSnowflake, ThermometerSun, Tornado, TriangleAlert, Waves, Wind } from 'lucide-react'

// The first that fits: "Flash Flood" before the storms, "Snow Squall" before the wind.
const ICONS = [
  [/tornado|waterspout/i, Tornado],
  [/flood|surf|rip current|tsunami|surge|seas|high water|low water|beach|hydrologic/i, Waves],
  [/thunderstorm|lightning/i, CloudLightning],
  [/winter|snow|blizzard|ice|freezing (rain|drizzle|spray)/i, Snowflake],
  [/freeze|frost|cold|chill/i, ThermometerSnowflake],
  [/heat/i, ThermometerSun],
  [/fire|red flag/i, Flame],
  [/air quality|smoke|ash/i, Haze],
  [/fog/i, CloudFog],
  [/wind|gale|hurricane|typhoon|tropical|dust|small craft|^storm (warning|watch)$/i, Wind],
]

/** The icon for an alert's hazard, or the warning triangle when it has none of its own. */
export const alertIcon = (event) => ICONS.find(([re]) => re.test((event ?? '').trim()))?.[1] ?? TriangleAlert
