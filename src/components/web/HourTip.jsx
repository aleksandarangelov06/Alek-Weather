import { WeatherIcon } from '../WeatherIcon'
import { getWeatherInfo, getWindDirection, toTemp } from '../../utils/weatherCodes'
import { formatPrecip, formatWind } from '../../utils/units'
import { whenLabel } from './hoursData'

/** One hour in full, beside where it is on an hour chart. `flip` puts it on the left. */
export function HourTip({ hour: at, left, flip, unit, units, timezone }) {
  return (
    <div
      className={`wh-tip${flip ? ' wh-tip--flip' : ''}`}
      style={{ left: `${left}px` }}
      aria-hidden="true"
    >
      <div className="wh-tip-when">{whenLabel(at, timezone)}</div>
      <div className="wh-tip-cond">
        <span className="wh-tip-icon"><WeatherIcon id={getWeatherInfo(at.code, at.night).icon} alt="" /></span>
        <span className="wh-tip-temp">{toTemp(at.temp, unit)}°</span>
        <span>{getWeatherInfo(at.code, at.night).label}</span>
      </div>
      <dl className="wh-tip-rows">
        {at.feels != null && (<><dt>Feels like</dt><dd>{toTemp(at.feels, unit)}°</dd></>)}
        <dt>Precipitation</dt>
        <dd>{at.pop}%{at.amount >= 0.01 ? ` · ${formatPrecip(at.amount, units)}` : ''}</dd>
        {at.snow >= 0.01 && (<><dt>Snow</dt><dd>{formatPrecip(at.snow, units)}</dd></>)}
        {at.wind != null && (
          <>
            <dt>Wind</dt>
            <dd>
              {formatWind(at.wind, units)}
              {at.dir != null ? ` ${getWindDirection(at.dir)}` : ''}
              {at.gust != null && at.gust > at.wind + 3 ? `, gusts ${formatWind(at.gust, units)}` : ''}
            </dd>
          </>
        )}
        {at.humidity != null && (<><dt>Humidity</dt><dd>{Math.round(at.humidity)}%</dd></>)}
        {!at.night && at.uv != null && at.uv >= 1 && (<><dt>UV index</dt><dd>{Math.round(at.uv)}</dd></>)}
      </dl>
    </div>
  )
}
