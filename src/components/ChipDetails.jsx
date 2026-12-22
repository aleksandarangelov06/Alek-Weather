import { useId, useState } from 'react'
import { ClimateView } from './ClimateView'
import { PieceIcon } from './ClothingPieces'
import { afterSunset, buildBriefing, outfitPieces, outfitPlan, OUTFIT_SHORT, PIECE_LABELS } from '../utils/briefing'
import { chipRows, chipWeek } from '../utils/chipDetail'
import { smoothPath, useMeasure } from './web/chartUtils'
import { hourLabel } from './web/webData'
import { tempInk, toTemp } from '../utils/weatherCodes'
import { formatPrecip, formatVisibility, formatWind, snowText } from '../utils/units'
import './ChipDetails.css'

const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')

function Summary({ label, note }) {
  return (
    <div className="detail-summary">
      <div className="detail-summary-text">
        <div className="detail-summary-label">{label}</div>
        {note && <div className="detail-summary-note">{note}</div>}
      </div>
    </div>
  )
}

// Where a row's mark sits, 0 to 100: from zero for an amount, within the range for a temperature.
function scaleOf(rows, { dot, max }) {
  const values = rows.map(r => r.value).filter(v => v != null)
  if (dot) {
    const lo = Math.min(...values), hi = Math.max(...values)
    return (v) => (hi === lo ? 50 : 5 + ((v - lo) / (hi - lo)) * 90)
  }
  const top = max ?? Math.max(...values, 0)
  return (v) => (top > 0 ? Math.min(100, (v / top) * 100) : 0)
}

function Rows({ title, aside, rows, dot, max, format, formatSub, color }) {
  if (!rows.some(r => r.value != null)) return null
  const at = scaleOf(rows, { dot, max })
  const subs = !!formatSub && rows.some(r => r.sub != null)
  return (
    <section className="detail-section" style={color ? { '--chip-c': color } : undefined}>
      <div className="detail-section-label">
        {title}
        {aside && <span className="detail-section-aside">{aside}</span>}
      </div>
      <ul className={`chip-rows${subs ? ' chip-rows--sub' : ''}`}>
        {rows.map(r => (
          <li key={r.key} className={`chip-row${r.on ? ' chip-row--on' : ''}`}>
            <span className="chip-row-when">{r.when}</span>
            <span className={`chip-row-track${dot ? ' chip-row-track--dot' : ''}`} aria-hidden="true">
              {r.value != null && (dot
                ? <span className="chip-row-dot" style={{ left: `${at(r.value)}%` }} />
                : r.value > 0 && <span className="chip-row-bar" style={{ width: `${at(r.value)}%` }} />)}
            </span>
            <span className="chip-row-value">{r.value == null ? '-' : format(r.value)}</span>
            {subs && <span className="chip-row-sub">{r.sub != null ? formatSub(r.sub) : ''}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

// "Long sleeves and coat"
const listed = (ids) => {
  const names = ids.map((id, i) => (i ? PIECE_LABELS[id].toLowerCase() : PIECE_LABELS[id]))
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? ''
}

// The day's clothes as a sentence: "Long sleeves and coat until 11 AM, then jacket."
function wearSentence(stretches, whole) {
  if (stretches.length === 1) return `${[listed(stretches[0].pieces), whole].filter(Boolean).join(' ')}.`
  const shown = stretches.slice(0, 3)
  return `${shown.map((s, i) => {
    const what = i ? `then ${lowerFirst(listed(s.pieces))}` : listed(s.pieces)
    return i < stretches.length - 1 ? `${what} until ${s.to}` : what
  }).join(', ')}.`
}

function wetSentence(wet, whole) {
  if (!wet) return 'No rain or snow expected.'
  const when = wet.from && wet.to ? `from ${wet.from} to ${wet.to}`
    : wet.from ? `from ${wet.from}`
    : wet.to ? `until ${wet.to}` : whole
  const bring = wet.accessory === 'boots' ? 'boots' : 'an umbrella'
  return wet.sure
    ? `${wet.noun} likely ${when}, so ${wet.accessory === 'boots' ? 'wear' : 'bring'} ${bring}.`
    : `${wet.noun} possible ${when}, so ${wet.accessory === 'boots' ? 'wear' : 'bring'} ${bring} just in case.`
}

// What fits in a block this wide: every piece by name, the outer one, or its icon.
function blockLabel(s, px) {
  const [short, icon] = OUTFIT_SHORT[s.item]
  const fits = (text, icons) => text.length * 7.6 + icons * 24 + 20 <= px
  const full = listed(s.pieces)
  if (fits(full, s.pieces.length)) return { icons: s.pieces, text: full }
  if (fits(short, 1)) return { icons: [icon], text: short }
  return { icons: px >= 26 ? [icon] : [], text: null }
}

// The hours to label, evenly spaced from the chart's start to its end: five where they can be
// (6 AM, 10 AM, 2 PM, 6 PM, 10 PM). An odd number of hours rounds to the nearest whole one.
function barTicks({ hours, end }) {
  const all = [...hours, end]
  const n = hours.length
  const gaps = n < 4 ? n : [4, 5, 3].find(k => n % k === 0) ?? 4
  return Array.from({ length: gaps + 1 }, (_, i) => ({ ...all[Math.round((i / gaps) * n)], at: (i / gaps) * 100 }))
}

// Morning, afternoon and evening, with where each starts and ends along the hours.
function dayParts(hours) {
  const out = []
  hours.forEach((h, i) => {
    const hour = +h.time.slice(11, 13)
    const name = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'
    const last = out[out.length - 1]
    if (last?.name === name) last.end = i + 1
    else out.push({ name, start: i, end: i + 1 })
  })
  return out
}

const CHART_H = 158
const CURVE_TOP = 34    // room for the temperatures over the curve
const CURVE_BOTTOM = 82 // and for the clothes under it
const MIN_SPAN = 15     // °F, so a steady day draws as a steady line

// The day as a chart: how it feels, hour by hour, over a block for each change of clothes.
function WearChart({ plan, whole, deg, ink }) {
  const [ref, width] = useMeasure()
  const clipId = `wear-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const { stretches, hours, end, lo, hi } = plan
  const extra = plan.wet ? [plan.wet.accessory] : []
  const n = hours.length
  const x = (i) => (i / n) * width
  const span = Math.max(hi - lo, MIN_SPAN)
  const y = (f) => CURVE_TOP + (((lo + hi + span) / 2 - f) / span) * (CURVE_BOTTOM - CURVE_TOP)
  const line = smoothPath([...hours, end].map((h, i) => [x(i), y(h.feels)]))
  const ticks = barTicks(plan)
  const parts = dayParts(hours)
  const nameOf = (h) => (h.now ? 'Now' : hourLabel(h.time))
  const side = (at) => (at === 0 ? 'start' : at === 100 ? 'end' : 'middle')
  const blocks = stretches.map(s => ({ ...s, x: x(hours.findIndex(h => h.time === s.start)), w: x(s.count) }))

  return (
    <div className="wear-chart-wrap" ref={ref}>
      {width > 0 && (
        <>
          <div className="wear-parts" aria-hidden="true">
            {parts.map(p => (
              <span key={p.name} style={{ width: x(p.end - p.start) }}>{x(p.end - p.start) >= 62 ? p.name : ''}</span>
            ))}
          </div>
          <div className="wear-chart">
            <svg
              width={width} height={CHART_H} role="img"
              aria-label={`How it feels by hour: ${ticks.map(t => `${deg(t.feels)} at ${nameOf(t)}`).join(', ')}`}
            >
              <defs><clipPath id={clipId}><path d={`${line} L ${width} ${CHART_H} L 0 ${CHART_H} Z`} /></clipPath></defs>
              <g clipPath={`url(#${clipId})`}>
                {blocks.map((b, i) => (
                  <rect
                    key={b.start} className="wear-block-fill" style={ink((b.lo + b.hi) / 2)}
                    x={b.x + (i ? 1 : 0)} y="0" height={CHART_H}
                    width={Math.max(0, b.w - (i ? 1 : 0) - (i < blocks.length - 1 ? 1 : 0))}
                  />
                ))}
              </g>
              {parts.slice(1).map(p => <line key={p.name} className="wear-part-line" x1={x(p.start)} x2={x(p.start)} y1="0" y2={CHART_H} />)}
              <path className="wear-curve" d={line} />
              {ticks.map(t => {
                const px = (t.at / 100) * width
                return (
                  <g key={t.at}>
                    {t.at > 0 && t.at < 100 && <circle className="wear-dot" cx={px} cy={y(t.feels)} r="3.5" />}
                    <text className="wear-temp" x={px} y={y(t.feels) - 11} textAnchor={side(t.at)}>{deg(t.feels)}</text>
                  </g>
                )
              })}
            </svg>
            <div className="wear-blocks" aria-hidden="true">
              {blocks.map(b => {
                // One block needs no name, the sentence above has it: say how long it lasts.
                const { icons, text } = blocks.length === 1
                  ? { icons: [...b.pieces, ...extra], text: whole.charAt(0).toUpperCase() + whole.slice(1) }
                  : blockLabel(b, b.w)
                return (
                  <div key={b.start} className="wear-block" style={{ width: b.w }}>
                    {icons.map(id => <PieceIcon key={id} id={id} size={20} />)}
                    {text && <span>{text}</span>}
                  </div>
                )
              })}
            </div>
          </div>
          <div className="wear-hours" aria-hidden="true">
            {ticks.map(t => (
              <span key={t.at} className={`wear-hour wear-hour--${side(t.at)}`} style={{ left: `${t.at}%` }}>{nameOf(t)}</span>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/**
 * Clothing: a day in a sentence and a chart, with a switch between today and tomorrow. It
 * opens on the day whose chip was tapped.
 */
function WearPage({ snap, unit, mono }) {
  const { hourly, daily, nowIso, fromHour } = snap
  const [day, setDay] = useState(snap.live ? 'today' : 'tomorrow')
  const todayStr = nowIso.slice(0, 10)
  const live = day === 'today'
  const deg = (f) => `${toTemp(f, unit)}°`
  const ink = (f) => ({ '--wear-c': mono ? 'var(--text-primary)' : tempInk(f) })

  const evening = afterSunset({ daily, todayStr, nowIso })
  const tomorrowStr = daily?.time?.find(d => d > todayStr)
  const plans = {
    today: outfitPlan({ hourly, dateStr: todayStr, fromHour, live: true }),
    tomorrow: outfitPlan({ hourly, dateStr: tomorrowStr }),
  }
  const days = [
    { id: 'today', label: evening ? 'Tonight' : 'Today' },
    { id: 'tomorrow', label: 'Tomorrow' },
  ]
  const plan = plans[day]
  const first = plan.stretches[0]
  if (!first) return null

  // The chip dresses for the coldest of the next few hours, which can be more than the
  // first block calls for: say why.
  const outfit = buildBriefing({ hourly, daily, todayStr, nowHour: fromHour, day })?.outfit
  const base = outfit ? outfitPieces(outfit.item) : []
  const colder = outfit && base.join() !== first.pieces.join() && outfit.feels < first.lo
  const over = outfit?.when === 'Now' ? 'within a few hours' : lowerFirst(outfit?.when)
  const span = !live ? 'all day' : evening ? 'tonight' : 'rest of the day'
  const whole = span === 'rest of the day' ? `for the ${span}` : span
  const pieces = [...new Set([...plan.stretches.flatMap(s => s.pieces), ...(plan.wet ? [plan.wet.accessory] : [])])]

  return (
    <>
      <div className={`glance-switch wear-switch${live ? '' : ' glance-switch--tomorrow'}`} role="group" aria-label="Day to show">
        <span className="glance-switch-pill" aria-hidden="true" />
        {days.map(({ id, label }) => (
          <button
            key={id} type="button" className="glance-switch-btn"
            onClick={() => setDay(id)} aria-pressed={day === id} disabled={!plans[id].stretches.length}
          >
            {label}
          </button>
        ))}
      </div>
      <section>
        {/* "Tonight" is on the switch already. */}
        <p className="wear-lead">{wearSentence(plan.stretches, live && evening ? '' : whole)}</p>
        <p className="wear-note">
          {colder && `It drops to ${deg(outfit.feels)} ${over}, so start with ${lowerFirst(listed(base))}. `}
          {wetSentence(plan.wet, whole)}
        </p>
        <WearChart plan={plan} whole={span} deg={deg} ink={ink} />
      </section>
      <ul className="wear-key" aria-label="What the icons mean">
        {pieces.map(id => (
          <li key={id}><PieceIcon id={id} size={20} />{PIECE_LABELS[id]}</li>
        ))}
      </ul>
    </>
  )
}

/**
 * The page a Briefing chip opens. `snap` is what the chip stood for when it was tapped
 * (BriefingCard's openChip), so a refresh behind the page can't change what it's about.
 */
export function ChipDetails({ snap, unit, units, mono = false }) {
  const { kind, item, dateStr, daily, hourly, place, timezone, live } = snap

  if (kind === 'wear') return <WearPage snap={snap} unit={unit} mono={mono} />
  if (kind === 'averages') {
    return (
      <ClimateView
        latitude={place?.latitude} longitude={place?.longitude} timezone={timezone}
        daily={daily} hourly={hourly} unit={unit} units={units} colorCoding={!mono} date={dateStr}
      />
    )
  }

  const deg = (f) => `${toTemp(f, unit)}°`
  const pct = (v) => `${Math.round(v)}%`
  const looks = {
    temp:  { title: 'Temperature', dot: true, format: deg, formatSub: (f) => `Feels ${deg(f)}` },
    feels: { title: 'Feels like', dot: true, format: deg },
    rain:  { title: 'Chance of rain', max: 100, format: pct, formatSub: (v) => formatPrecip(v, units) },
    snow:  { title: 'Chance of snow', max: 100, format: pct, formatSub: (v) => snowText(v, units) },
    wind:  { title: 'Wind gusts', format: (v) => formatWind(v, units) },
    fog:   { title: 'Visibility', max: 16093, format: (v) => formatVisibility(v, units) },
    uv:    { title: 'UV index', max: 11, format: (v) => String(Math.round(v)) },
    air:   { title: 'Air quality index', format: (v) => String(Math.round(v)) },
  }
  const { metric, rows } = chipRows(snap)
  const week = chipWeek(snap)
  const weekLooks = {
    high: { title: 'Highs this week', dot: true, format: deg },
    rain: { title: 'Rain this week', format: (v) => formatPrecip(v, units) },
    snow: { title: 'Snow this week', format: (v) => snowText(v, units) },
    wind: { title: 'Top winds this week', format: (v) => formatWind(v, units) },
  }
  const day = live ? 'Today' : 'Tomorrow'
  const label = kind === 'hazard' ? (live ? item.when : `Tomorrow, ${lowerFirst(item.when)}`) : day
  const color = mono ? 'var(--text-primary)' : snap.color
  const named = (r) => ({ ...r, when: r.now ? 'Now' : hourLabel(r.time) })

  return (
    <>
      <Summary label={label} note={item.detail} />
      {week && <Rows {...weekLooks[week.metric]} rows={week.rows} color={color} />}
      <Rows {...looks[metric]} aside={day} rows={rows.map(named)} color={color} />
    </>
  )
}
