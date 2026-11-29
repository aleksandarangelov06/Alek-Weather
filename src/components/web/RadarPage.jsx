import { WeatherRadar } from '../WeatherRadarLazy'

export function RadarPage({ location, timezone, radarMode, radarSource, weatherAnimations = true, snow = false }) {
  return (
    <div className="web-page web-page--radar">
      <WeatherRadar location={location} timezone={timezone} mode={radarMode} source={radarSource} rainFx={weatherAnimations} snow={snow} fill />
    </div>
  )
}
