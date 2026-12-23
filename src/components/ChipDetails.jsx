import { useId, useState } from 'react'
import { ClimateView } from './ClimateView'
import { PieceIcon } from './ClothingPieces'
import { afterSunset, buildBriefing, outfitPieces, outfitPlan, OUTFIT_SHORT, PIECE_LABELS } from '../utils/briefing'
import { FillFade, HourChart, WeekChart } from './ChipCharts'
import { barTicks, chipLead, chipRows, chipWeek, dayParts } from '../utils/chipDetail'
import { smoothPath, useBox, useMeasure } from './web/chartUtils'
import { hourLabel } from './web/webData'
import { tempInk, toTemp } from '../utils/weatherCodes'
import { formatPrecip, formatVisibility, formatWind, snowText, unitSuffix, unitText } from '../utils/units'
import './ChipDetails.css'

const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')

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

const CHART_LEAST = 158
const CURVE_TOP = 34    // room for the temperatures over the curve
const CURVE_FOOT = 76   // and for the clothes under it
const MIN_SPAN = 15     // °F, so a steady day draws as a steady line

// The day as a chart: how it feels, hour by hour, over a block for each change of clothes.
function WearChart({ plan, whole, deg, ink, mono }) {
  const [ref, width] = useMeasure()
  const [chartRef, { height }] = useBox()
  const H = Math.max(CHART_LEAST, height)
  const clipId = `wear-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const { stretches, hours, end, lo, hi } = plan
  const extra = plan.wet ? [plan.wet.accessory] : []
  const n = hours.length
  const x = (i) => (i / n) * width
  const span = Math.max(hi - lo, MIN_SPAN)
  const y = (f) => CURVE_TOP + (((lo + hi + span) / 2 - f) / span) * (H - CURVE_FOOT - CURVE_TOP)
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
          <div className="wear-chart" ref={chartRef}>
            <svg
              width={width} height={H} role="img"
              aria-label={`How it feels by hour: ${ticks.map(t => `${deg(t.feels)} at ${nameOf(t)}`).join(', ')}`}
            >
              <defs><clipPath id={clipId}><path d={`${line} L ${width} ${H} L 0 ${H} Z`} /></clipPath><FillFade id={clipId} width={width} height={H} /></defs>
              <g clipPath={`url(#${clipId})`} mask={`url(#${clipId}-fade)`}>
                {blocks.map((b, i) => (
                  <rect
                    key={b.start} className={`wear-block-fill${mono ? ' wear-block-fill--plain' : ''}`} style={ink((b.lo + b.hi) / 2)}
                    x={b.x + (i ? 1 : 0)} y="0" height={H}
                    width={Math.max(0, b.w - (i ? 1 : 0) - (i < blocks.length - 1 ? 1 : 0))}
                  />
                ))}
              </g>
              {parts.slice(1).map(p => <line key={p.name} className="wear-part-line" x1={x(p.start)} x2={x(p.start)} y1="0" y2={H} />)}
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
      <section className="chart-fill">
        {/* "Tonight" is on the switch already. */}
        <p className="wear-lead">{wearSentence(plan.stretches, live && evening ? '' : whole)}</p>
        <p className="wear-note">
          {colder && `It drops to ${deg(outfit.feels)} ${over}, so start with ${lowerFirst(listed(base))}. `}
          {wetSentence(plan.wet, whole)}
        </p>
        <WearChart plan={plan} whole={span} deg={deg} ink={ink} mono={mono} />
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
  const snowUnit = units?.precip === 'mm' ? 'cm' : 'in'
  const snowNumber = (v) => snowText(v, units).split(' ')[0]
  // `format` reads out one hour in full; `short` is for the labels along the curve, which
  // leave the unit to the title.
  const looks = {
    temp:  { title: 'Temperature', span: MIN_SPAN, format: deg, formatSub: (f) => `Feels ${deg(f)}` },
    feels: { title: 'Feels like', span: MIN_SPAN, format: deg },
    rain:  { title: 'Chance of rain', max: 100, format: pct, formatSub: (v) => formatPrecip(v, units), amounts: 'Rain each hour' },
    snow:  { title: 'Chance of snow', max: 100, format: pct, formatSub: (v) => snowText(v, units), amounts: 'Snow each hour' },
    wind:  { title: `Wind gusts (${unitSuffix('wind', units)})`, format: (v) => formatWind(v, units), short: (v) => unitText('wind', v, units) },
    fog:   { title: `Visibility (${unitSuffix('visibility', units)})`, max: 16093, format: (v) => formatVisibility(v, units), short: (v) => unitText('visibility', v, units) },
    uv:    { title: 'UV index', max: 11, format: (v) => String(Math.round(v)) },
    air:   { title: 'Air quality index', format: (v) => String(Math.round(v)) },
  }
  const { metric, rows, end } = chipRows(snap)
  const week = chipWeek(snap)
  const weekLooks = {
    high: { title: 'Highs this week', line: true, format: deg },
    rain: { title: `Rain this week (${unitSuffix('precip', units)})`, format: (v) => (v > 0 ? unitText('precip', v, units) : '0') },
    snow: { title: `Snow this week (${snowUnit})`, format: (v) => (v > 0 ? snowNumber(v) : '0') },
    wind: { title: `Top winds this week (${unitSuffix('wind', units)})`, format: (v) => unitText('wind', v, units) },
  }
  const color = mono ? 'var(--text-primary)' : snap.color
  const { lead, note } = chipLead(snap)

  return (
    <>
      <section>
        <p className="wear-lead">{lead}</p>
        {note && <p className="wear-note">{note}</p>}
      </section>
      {week && <WeekChart {...weekLooks[week.metric]} rows={week.rows} color={color} />}
      <HourChart
        {...looks[metric]} rows={rows} end={end} color={color} day={live ? 'Today' : 'Tomorrow'}
        name={kind === 'hazard' ? item.label : null} Icon={snap.Icon}
      />
    </>
  )
}
