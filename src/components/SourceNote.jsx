import { liveWeatherSource } from '../utils/weatherCodes'
import { conditionLine, modelName } from './sourceWords'

/**
 * Whose data this is, at the foot of a forecast. The link has to be there: Open-Meteo's license
 * asks for one next to its data. `conditions` adds where the weather now was read.
 */
export function SourceNote({ current, minutely, radarClear, conditions = false }) {
  if (!current) return null
  if (current.test) return <div className="source-note"><p>A made-up forecast, for testing</p></div>
  // nws_hourly alone is enough for readings saved before nws_forecast existed.
  const nws = current.nws_forecast || current.nws_hourly
  const model = modelName(current)
  const source = conditions && liveWeatherSource(current, minutely, radarClear)
  const link = <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>
  return (
    <div className="source-note">
      {source && <p>{conditionLine(source, current)}</p>}
      <p>{nws ? <>Weather data from {link} and NWS</> : model ? <>Weather data from the {model}, through {link}</> : <>Weather data from {link}</>}</p>
    </div>
  )
}
