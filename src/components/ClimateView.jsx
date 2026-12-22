import { useEffect, useId, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { useClimate, dateName, monthName } from '../utils/climate'
import { tempInk, toTemp } from '../utils/weatherCodes'
import { formatPrecip, unitSuffix, unitText } from '../utils/units'
import { smoothPath, useMeasure } from './web/chartUtils'
import { hourIndexesForDate } from './web/webData'
import './ClimateView.css'

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const HOUR_TICKS = [[0, '12 AM'], [6, '6 AM'], [12, '12 PM'], [18, '6 PM']]

const finite = (v) => v != null && Number.isFinite(v)
const toDisplay = (f, unit) => (unit === 'C' ? (f - 32) * 5 / 9 : f)
const fromDisplay = (t, unit) => (unit === 'C' ? t * 9 / 5 + 32 : t)

// Axis bounds in the unit on show, on whole steps, with a little room either side.
function bounds(values, step, room = 1) {
  const lo = Math.min(...values), hi = Math.max(...values)
  const min = Math.floor((lo - room) / step) * step
  const max = Math.ceil((hi + room) / step) * step
  return { min, max: max === min ? min + step : max }
}

// A vertical gradient that colors by temperature: any mark drawn with it takes the color
// of the temperature at its height.
function TempGradient({ id, y, min, max, unit, colorCoding }) {
  const stops = 6
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(max)} y2={y(min)}>
      {Array.from({ length: stops }, (_, i) => {
        const t = max - (i / (stops - 1)) * (max - min)
        return (
          <stop
            key={i}
            offset={`${(i / (stops - 1)) * 100}%`}
            style={{ stopColor: colorCoding ? tempInk(fromDisplay(t, unit)) : 'var(--accent)' }}
          />
        )
      })}
    </linearGradient>
  )
}

function YTicks({ min, max, step, y, x, width }) {
  const out = []
  for (let v = min; v <= max + 1e-6; v += step) {
    out.push(
      <g key={v}>
        <line className="clim-grid" x1="0" x2={width} y1={y(v)} y2={y(v)} />
        <text className="clim-axis" x={x} y={y(v) + 4}>{Math.round(v)}°</text>
      </g>,
    )
  }
  return out
}

// Today's forecast, hour by hour, over the range those hours usually fall in.
function DayChart({ band, today, high, unit, colorCoding, dayName = 'Today' }) {
  const [ref, width] = useMeasure()
  const gradId = useId().replace(/:/g, '')
  const H = 230, top = 46, bottom = 26, right = 36
  const shown = today.map((v) => (finite(v) ? toDisplay(v, unit) : null))
  const values = [...band.flatMap((b) => [toDisplay(b[0], unit), toDisplay(b[2], unit)]), ...shown.filter(finite)]
  const span = Math.max(...values) - Math.min(...values)
  const step = span > 45 ? 10 : 5
  const { min, max } = bounds(values, step)
  const plotW = Math.max(0, width - right)
  const x = (h) => (h / 23) * plotW
  const y = (v) => top + (1 - (v - min) / (max - min)) * (H - top - bottom)

  const upper = band.map((b, h) => [x(h), y(toDisplay(b[2], unit))])
  const lower = band.map((b, h) => [x(h), y(toDisplay(b[0], unit))]).reverse()
  const area = `${smoothPath(upper)} ${smoothPath(lower).replace(/^M/, 'L')} Z`
  const middle = smoothPath(band.map((b, h) => [x(h), y(toDisplay(b[1], unit))]))

  const pts = shown.map((v, h) => (v == null ? null : [x(h), y(v)])).filter(Boolean)
  let peak = -1
  shown.forEach((v, h) => { if (v != null && (peak < 0 || v > shown[peak])) peak = h })
  const peakX = peak >= 0 ? x(peak) : 0
  const labelX = Math.min(Math.max(peakX, 46), plotW - 46)

  const range = `${toTemp(Math.min(...band.map((b) => b[0])), unit)}° to ${toTemp(Math.max(...band.map((b) => b[2])), unit)}°`
  return (
    <div className="clim-chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`${dayName}'s forecast against the normal range, ${range}${high != null ? `. ${dayName}'s high ${toTemp(high, unit)}°` : ''}`}>
          <defs><TempGradient id={gradId} y={y} min={min} max={max} unit={unit} colorCoding={colorCoding} /></defs>
          <YTicks min={min} max={max} step={step} y={y} x={plotW + 8} width={plotW} />
          <path className="clim-band" d={area} fill={`url(#${gradId})`} />
          <path className="clim-mid" d={middle} />
          {pts.length > 1 && <path className="clim-today" d={smoothPath(pts)} />}
          {peak >= 0 && (
            <g className="clim-peak">
              <circle cx={peakX} cy={y(shown[peak])} r="5" />
              <text className="clim-peak-label" x={labelX} y={y(shown[peak]) - 30} textAnchor="middle">{dayName}’s high</text>
              <text className="clim-peak-value" x={labelX} y={y(shown[peak]) - 11} textAnchor="middle">
                {toTemp(high ?? today[peak], unit)}°
              </text>
            </g>
          )}
          {HOUR_TICKS.map(([h, label]) => (
            <text key={h} className="clim-axis" x={x(h)} y={H - 6} textAnchor={h === 0 ? 'start' : 'middle'}>{label}</text>
          ))}
        </svg>
      )}
    </div>
  )
}

function MonthTemps({ months, month, unit, colorCoding }) {
  const [ref, width] = useMeasure()
  const gradId = useId().replace(/:/g, '')
  const H = 190, top = 22, bottom = 36, right = 34
  const values = months.flatMap((m) => [toDisplay(m.avgHigh, unit), toDisplay(m.avgLow, unit)])
  const { min, max } = bounds(values, 10, 2)
  const plotW = Math.max(0, width - right)
  const col = plotW / 12
  const barW = Math.min(10, col * 0.45)
  const y = (v) => top + (1 - (v - min) / (max - min)) * (H - top - bottom)
  return (
    <div className="clim-chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Average high and low for each month">
          <defs><TempGradient id={gradId} y={y} min={min} max={max} unit={unit} colorCoding={colorCoding} /></defs>
          <YTicks min={min} max={max} step={10} y={y} x={plotW + 8} width={plotW} />
          {months.map((m, i) => {
            const cx = (i + 0.5) * col
            const hi = y(toDisplay(m.avgHigh, unit)), lo = y(toDisplay(m.avgLow, unit))
            const now = i === month - 1
            return (
              <g key={i} className={`clim-month${now ? ' is-now' : ''}`}>
                <title>{`${monthName(i)}: average high ${toTemp(m.avgHigh, unit)}°, low ${toTemp(m.avgLow, unit)}°`}</title>
                <rect x={cx - barW / 2} y={hi} width={barW} height={Math.max(lo - hi, barW)} rx={barW / 2} fill={`url(#${gradId})`} />
                <text className="clim-bar-value" x={cx} y={hi - 5} textAnchor="middle">{toTemp(m.avgHigh, unit)}°</text>
                <text className="clim-bar-value" x={cx} y={lo + 12} textAnchor="middle">{toTemp(m.avgLow, unit)}°</text>
                <text className="clim-axis clim-month-letter" x={cx} y={H - 6} textAnchor="middle">{MONTH_LETTERS[i]}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

function MonthPrecip({ months, month, units }) {
  const [ref, width] = useMeasure()
  const H = 170, top = 20, bottom = 22, right = 4
  const max = Math.max(...months.map((m) => m.precip), 0.01)
  const plotW = Math.max(0, width - right)
  const col = plotW / 12
  const barW = Math.min(14, col * 0.55)
  const y = (v) => top + (1 - v / max) * (H - top - bottom)
  return (
    <div className="clim-chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Typical precipitation for each month">
          <line className="clim-grid" x1="0" x2={plotW} y1={y(0)} y2={y(0)} />
          {months.map((m, i) => {
            const cx = (i + 0.5) * col
            const now = i === month - 1
            return (
              <g key={i} className={`clim-month${now ? ' is-now' : ''}`}>
                <title>{`${monthName(i)}: about ${formatPrecip(m.precip, units)} over ${m.wetDays} wet days`}</title>
                <rect className="clim-precip-bar" x={cx - barW / 2} y={y(m.precip)} width={barW} height={Math.max(y(0) - y(m.precip), 2)} rx="3" />
                <text className="clim-bar-value" x={cx} y={y(m.precip) - 5} textAnchor="middle">{unitText('precip', m.precip, units)}</text>
                <text className="clim-axis clim-month-letter" x={cx} y={H - 6} textAnchor="middle">{MONTH_LETTERS[i]}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

function Stats({ items }) {
  return (
    <dl className="clim-stats">
      {items.filter((it) => it.value != null).map((it) => (
        <div key={it.label} className="clim-stat">
          <dt>{it.label}</dt>
          <dd style={it.color ? { color: it.color } : undefined}>{it.value}</dd>
          {it.sub && <dd className="clim-stat-sub">{it.sub}</dd>}
        </div>
      ))}
    </dl>
  )
}

function Waiting({ status, what, progress, retryAt, onRetry }) {
  // After a request limit, try again by itself once it should have cleared.
  useEffect(() => {
    if (status !== 'quota' || !retryAt) return
    const t = setTimeout(onRetry, Math.max(0, retryAt - Date.now()) + 500)
    return () => clearTimeout(t)
  }, [status, retryAt, onRetry])

  if (status === 'loading' || status === 'idle') {
    const count = progress?.total ? ` (${progress.done} of ${progress.total})` : ''
    return (
      <p className="clim-wait" role="status">
        {progress?.paused
          ? `Pausing for a moment so the forecast's own requests get through${count}…`
          : `Looking back through ${what}${count}…`}
      </p>
    )
  }
  const at = retryAt ? new Date(retryAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null
  return (
    <div className="clim-wait clim-wait--failed" role="status">
      <span>
        {status === 'quota'
          ? `The weather service's request limit has been reached for now.${at ? ` Trying again at ${at}.` : ''}`
          : 'Couldn’t load past weather.'}
      </span>
      <button type="button" className="clim-retry" onClick={onRetry}>
        <RotateCw size={13} aria-hidden="true" />
        Try again
      </button>
    </div>
  )
}

// How today's high sits against the usual spread of highs for the date.
function verdict(high, n) {
  if (high == null || n.highHigh == null) return 'Normals for today'
  if (high > n.highHigh + 8) return 'Much warmer than usual'
  if (high > n.highHigh) return 'Warmer than usual'
  if (high < n.highLow - 8) return 'Much colder than usual'
  if (high < n.highLow) return 'Colder than usual'
  return 'Within the normal range'
}

function wetVerdict(share) {
  if (share >= 0.5) return 'Often wet this time of year'
  if (share >= 0.25) return 'Wet some days this time of year'
  return 'Usually dry this time of year'
}

/**
 * Today and the months against the last 30 years. Loads the normals the first time it's
 * shown for a place (see utils/climate for what that costs and how long it's kept).
 * `date` (YYYY-MM-DD) puts another day of the forecast, like tomorrow, in today's place.
 */
export function ClimateView({ latitude, longitude, timezone, daily, hourly, unit, units, colorCoding = true, date = null }) {
  const [tab, setTab] = useState('temp')
  const tabsId = useId()
  const c = useClimate({ latitude, longitude, timezone }, { fetch: true })
  const isoToday = `${new Date().toLocaleDateString('en-CA', { timeZone: timezone })}`
  const other = date && date !== isoToday ? date : null
  const otherDay = other ? c.days?.[other.slice(5)] : null
  // The stored normals cover a few days either side of today.
  const n = !other ? c.today : otherDay && c.today ? { ...otherDay, from: c.today.from, to: c.today.to } : null
  const dateLabel = other ? dateName(+other.slice(5, 7), +other.slice(8, 10)) : c.dateLabel
  const dayName = other ? new Date(`${other}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' }) : 'Today'
  const dayIdx = other ? daily.time?.indexOf(other) ?? -1 : 0

  const todayHours = (() => {
    const idx = hourIndexesForDate(hourly, other ?? isoToday)
    return Array.from({ length: 24 }, (_, h) => {
      const i = idx.find((j) => +hourly.time[j].slice(11, 13) === h)
      return i == null ? null : hourly.temperature_2m[i]
    })
  })()
  const high = daily.temperature_2m_max?.[dayIdx] ?? null
  const precipToday = daily.precipitation_sum?.[dayIdx] ?? null
  const ink = (f) => (colorCoding && finite(f) ? tempInk(f) : undefined)
  const deg = (f) => (finite(f) ? `${toTemp(f, unit)}°` : null)

  const rangeLo = n ? Math.min(...n.band.map((b) => b[0])) : null
  const rangeHi = n ? Math.max(...n.band.map((b) => b[2])) : null
  const vsAvg = n && finite(high) ? toTemp(high, unit) - toTemp(n.avgHigh, unit) : null
  const years = n ? `${n.from} to ${n.to}` : ''

  return (
    <div className="clim">
      <div className="clim-tabs" role="tablist" aria-label="Averages">
        {[['temp', 'Temperature'], ['precip', 'Precipitation']].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${tabsId}-${id}`}
            aria-selected={tab === id}
            aria-controls={`${tabsId}-pane`}
            className={`clim-tab${tab === id ? ' is-on' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="clim-pane" id={`${tabsId}-pane`} role="tabpanel" aria-labelledby={`${tabsId}-${tab}`}>
        {!n ? (
          <Waiting status={c.todayStatus} what="30 years of weather" progress={c.progress} retryAt={c.retryAt} onRetry={c.retry} />
        ) : tab === 'temp' ? (
          <>
            <h3 className="clim-headline">{verdict(high, n)}</h3>
            <p className="clim-sub">Normal range for {dateLabel}: {deg(rangeLo)} to {deg(rangeHi)}</p>
            <DayChart band={n.band} today={todayHours} high={high} unit={unit} colorCoding={colorCoding} dayName={dayName} />
            <div className="clim-legend" aria-hidden="true">
              <span><i className="clim-key clim-key--today" />{dayName}</span>
              <span><i className="clim-key clim-key--band" />Normal range</span>
              <span><i className="clim-key clim-key--mid" />Typical</span>
            </div>

            <Stats items={[
              { label: 'Average high', value: deg(n.avgHigh), color: ink(n.avgHigh) },
              { label: 'Average low', value: deg(n.avgLow), color: ink(n.avgLow) },
              n.recordHigh && { label: 'Warmest', value: deg(n.recordHigh.value), sub: String(n.recordHigh.year), color: ink(n.recordHigh.value) },
              n.recordLow && { label: 'Coldest', value: deg(n.recordLow.value), sub: String(n.recordLow.year), color: ink(n.recordLow.value) },
            ].filter(Boolean)} />

            <p className="clim-summary">
              From {years}, hourly temperatures on {dateLabel} usually stayed between {deg(rangeLo)} and {deg(rangeHi)}.
              {' '}The average high is {deg(n.avgHigh)} and the average low is {deg(n.avgLow)}.
              {vsAvg != null && (
                vsAvg === 0
                  ? ` ${dayName}’s high of ${deg(high)} is right on average.`
                  : ` ${dayName}’s high of ${deg(high)} is ${Math.abs(vsAvg)}° ${vsAvg > 0 ? 'above' : 'below'} average.`
              )}
              {n.recordHigh && n.recordLow && (
                ` The warmest ${dateLabel} in that time reached ${deg(n.recordHigh.value)} in ${n.recordHigh.year}, and the coldest fell to ${deg(n.recordLow.value)} in ${n.recordLow.year}.`
              )}
            </p>

            <h4 className="clim-section">
              Monthly averages
              {c.months && <span className="clim-section-aside">{c.months.from} to {c.months.to}</span>}
            </h4>
            {c.months
              ? <MonthTemps months={c.months.months} month={c.month} unit={unit} colorCoding={colorCoding} />
              : <Waiting status={c.monthsStatus} what="each month" progress={c.progress} retryAt={c.retryAt} onRetry={c.retry} />}
          </>
        ) : (
          <>
            <h3 className="clim-headline">{wetVerdict(n.wetShare ?? 0)}</h3>
            <p className="clim-sub">
              Rain or snow on {Math.round((n.wetShare ?? 0) * 100)}% of days around {dateLabel}
            </p>
            <Stats items={[
              { label: 'Typical day', value: formatPrecip(n.avgPrecip, units) },
              { label: 'Wet days', value: `${Math.round((n.wetShare ?? 0) * 10)} in 10` },
              { label: dayName, value: finite(precipToday) ? formatPrecip(precipToday, units) : null, sub: 'Forecast' },
            ]} />
            <p className="clim-summary">
              From {years}, days around {dateLabel} averaged {formatPrecip(n.avgPrecip, units)} of rain and melted
              snow, and {Math.round((n.wetShare ?? 0) * 100)}% of them had some.
              {finite(precipToday) && (
                precipToday >= 0.01
                  ? ` ${dayName}, ${formatPrecip(precipToday, units)} is expected.`
                  : ` ${dayName} looks dry.`
              )}
            </p>

            <h4 className="clim-section">
              Monthly totals
              {c.months && <span className="clim-section-aside">{unitSuffix('precip', units)} · {c.months.from} to {c.months.to}</span>}
            </h4>
            {c.months
              ? <MonthPrecip months={c.months.months} month={c.month} units={units} />
              : <Waiting status={c.monthsStatus} what="each month" progress={c.progress} retryAt={c.retryAt} onRetry={c.retry} />}
          </>
        )}
      </div>

      <p className="clim-source">
        From ERA5 reanalysis, via Open-Meteo. Each date’s normals use the 3 days either side of it in every
        year. ERA5 describes a grid square about 25 km across, so it can read a little differently from a
        nearby weather station.
      </p>
    </div>
  )
}

