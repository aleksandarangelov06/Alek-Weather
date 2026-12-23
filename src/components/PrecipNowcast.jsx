import { memo, useMemo } from 'react'
import { liveWeatherCode, precipTier, SNOW_CODES } from '../utils/weatherCodes'
import { useMeasure } from './web/chartUtils'

// Thresholds in inches/15min (precipitation_unit=inch in API params)
const MAX_P   = 0.12   // ~12mm/hr ceiling
const MED_P   = 0.08   // ~8mm/hr
const LIGHT_P = 0.02   // ~2mm/hr
const SPAN_MIN = 60    // minutes to display on X axis

const TIER_RATE = { 1: LIGHT_P, 2: MED_P, 3: MAX_P, 4: MAX_P }

const PHONE = {
  h: 90, pl: 44, pr: 6, pt: 8, pb: 22,
  bandFont: 7, timeFont: 7.5, hair: 0.8, dash: '3 3', stroke: 1.5, gap: 4,
}
const WIDE = {
  h: 152, pl: 66, pr: 8, pt: 10, pb: 26,
  bandFont: 12.5, timeFont: 12.5, hair: 1, dash: '4 4', stroke: 2, gap: 10,
}
const WIDE_FALLBACK_W = 900

// Rate → y, against a chart bottom `cb` and height `ch` that differ per flavour.
const yFor = (p, cb, ch) => cb - (Math.min(Math.max(p, 0), MAX_P) / MAX_P) * ch

function nowLabel(snow, trend) {
  if (trend === 'starting') return snow ? 'Just started snowing' : 'Just started raining'
  if (trend === 'ending') return 'Letting up'
  return snow ? 'Snowing now' : 'Raining now'
}

function buildPath(pts, cb) {
  if (pts.length < 2) return { line: '', area: '' }
  const f = (n) => n.toFixed(2)
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], c = pts[i]
    const cx = (p.x + c.x) / 2
    d += ` C${f(cx)},${f(p.y)} ${f(cx)},${f(c.y)} ${f(c.x)},${f(c.y)}`
  }
  return {
    line: d,
    area: `${d} L${f(pts.at(-1).x)},${cb} L${f(pts[0].x)},${cb} Z`,
  }
}

export const PrecipNowcast = memo(function PrecipNowcast({ minutely, currentTime, mode = 'auto', current = null, radarClear = null, radarTrend = null, wide = false, title = 'Precipitation' }) {
  const [plotRef, measured] = useMeasure()

  const L = wide ? WIDE : PHONE
  const VW = wide ? (measured || WIDE_FALLBACK_W) : 300
  const VH = L.h
  const CX = L.pl
  const CW = Math.max(VW - L.pl - L.pr, 1)
  const CH = VH - L.pt - L.pb
  const CB = L.pt + CH

  const Y_LIGHT = yFor(LIGHT_P, CB, CH)
  const Y_MED   = yFor(MED_P, CB, CH)
  const liveCode = liveWeatherCode(current, minutely, radarClear)
  const rainingNow = precipTier(liveCode) > 0

  const data = useMemo(() => {
    const times = minutely?.time
    const precip = minutely?.precipitation
    if (!times?.length || !precip?.length || !currentTime) return null

    // String comparison is timezone-safe since both are from the same API response
    let si = times.findIndex(t => t >= currentTime)
    if (si < 0) si = Math.max(0, times.length - 5)

    const N = Math.min(5, times.length - si)
    if (N < 2) return null

    const pts = Array.from({ length: N }, (_, i) => {
      const minFromStart = i * 15
      return {
        x: CX + (minFromStart / SPAN_MIN) * CW,
        y: yFor(precip[si + i] ?? 0, CB, CH),
        p: precip[si + i] ?? 0,
        min: minFromStart,
      }
    })

    if (rainingNow) {
      const observed = current?.weather_code_confirmed || radarClear === false
      const measured = (current?.precipitation ?? 0) / 4
      const fromCode = observed ? (TIER_RATE[precipTier(liveCode)] ?? 0) : 0
      const observedNow = Math.max(measured, fromCode)
      if (observedNow > pts[0].p) pts[0] = { ...pts[0], p: observedNow, y: yFor(observedNow, CB, CH) }
    }

    const allDry = pts.every(p => p.p < 0.001)
    const willRain = pts.slice(1).some(p => p.p >= LIGHT_P)
    return { pts, allDry, willRain }
  }, [minutely, currentTime, rainingNow, liveCode, current?.precipitation,
    current?.weather_code_confirmed, radarClear, CX, CW, CB, CH])

  if (!data) return null
  if (mode === 'off') return null

  const { pts, allDry, willRain } = data

  if (mode === 'auto') {
    if (!rainingNow && !willRain) return null
  }

  const { line, area } = buildPath(pts, CB)

  // The wide graph has room for whole words, and names its left edge.
  const bands = wide ? ['Heavy', 'Medium', 'Light'] : ['HEAVY', 'MED', 'LIGHT']
  const xLabels = (wide ? pts : pts.slice(1)).map((p, i, all) => ({
    x: p.x,
    anchor: !wide ? 'middle' : i === 0 ? 'start' : i === all.length - 1 ? 'end' : 'middle',
    label: !wide ? (p.min >= 60 ? '+1hr' : `+${p.min}m`)
      : p.min === 0 ? 'Now' : p.min >= 60 ? '1 hr' : `${p.min} min`,
  }))

  const nudge = L.bandFont * 0.36
  const yHeavyLabel = (L.pt + Y_MED) / 2 + nudge
  const yMedLabel   = (Y_MED + Y_LIGHT) / 2 + nudge
  const yLightLabel = (Y_LIGHT + CB) / 2 + nudge

  return (
    <div className="card nowcast-card">
      <div className="nowcast-header">
        <span className="section-label" style={{ margin: 0 }}>{title}</span>
        {rainingNow
          ? <span className="nowcast-now">{nowLabel(SNOW_CODES.has(liveCode), radarTrend)}</span>
          : radarTrend === 'ending'
            ? <span className="nowcast-dry">Just stopped</span>
            : allDry && <span className="nowcast-dry">None expected</span>}
      </div>
      <div ref={plotRef} style={{ marginTop: 10, overflow: 'hidden' }}>
        <svg
          viewBox={`0 0 ${VW} ${VH}`}
          width={wide ? VW : undefined}
          height={wide ? VH : undefined}
          style={wide
            ? { display: 'block' }
            : { width: '100%', height: 'auto', display: 'block' }}
          aria-label="Next-hour precipitation forecast"
        >
          {/* Dashed zone dividers */}
          <line x1={CX} y1={Y_MED}   x2={CX + CW} y2={Y_MED}
            stroke="var(--border)" strokeWidth={L.hair} strokeDasharray={L.dash} />
          <line x1={CX} y1={Y_LIGHT} x2={CX + CW} y2={Y_LIGHT}
            stroke="var(--border)" strokeWidth={L.hair} strokeDasharray={L.dash} />

          {/* Baseline */}
          <line x1={CX} y1={CB} x2={CX + CW} y2={CB}
            stroke="var(--border)" strokeWidth={L.hair} />

          {/* Area fill */}
          <path d={area} fill="var(--accent)" fillOpacity="0.15" />
          {/* Stroke line */}
          <path d={line} fill="none" stroke="var(--accent)" strokeWidth={L.stroke}
            strokeLinecap="round" strokeLinejoin="round" />

          {/* Y-axis labels */}
          <text x={CX - L.gap} y={yHeavyLabel} textAnchor="end" fontSize={L.bandFont}
            fill="var(--text-tertiary)" fontFamily="inherit" fontWeight="600">{bands[0]}</text>
          <text x={CX - L.gap} y={yMedLabel}   textAnchor="end" fontSize={L.bandFont}
            fill="var(--text-tertiary)" fontFamily="inherit" fontWeight="600">{bands[1]}</text>
          <text x={CX - L.gap} y={yLightLabel} textAnchor="end" fontSize={L.bandFont}
            fill="var(--text-tertiary)" fontFamily="inherit" fontWeight="600">{bands[2]}</text>

          {/* X-axis time labels */}
          {xLabels.map(({ x, label, anchor }) => (
            <text key={label} x={x} y={VH - L.pb / 4} textAnchor={anchor} fontSize={L.timeFont}
              fill="var(--text-tertiary)" fontFamily="inherit">
              {label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  )
})
