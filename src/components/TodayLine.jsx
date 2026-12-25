import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { DetailCover } from './DetailCover'
import { ChipDetails } from './startupParts'
import { LEVEL_COLOR, hazardIcon, hazardFmt } from './glanceShared'
import { hourlyAsNow } from '../utils/weatherCodes'
import { todayWindow, dayHazards } from '../utils/todayOutlook'
import { buildBriefing, placeNow } from '../utils/briefing'
import { useCoverHistory } from '../utils/detailCover'
import { PAGE_OUT_MS } from '../utils/growPage'

// A hazard's icon sits in a spot colored by how bad it is, on the Details tiles' own scale (22-redesign.css).
const LEVEL_LOOK = { severe: 'severe', warning: 'moderate' }
const HAZARDS_MAX = 2

const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '')

/**
 * What the current weather above it doesn't say about today (phone styles): when rain or snow
 * comes later, in a sentence, and a chip for each serious hazard. A dry, ordinary day has
 * neither, and it isn't drawn at all. `rainSaid`: the rain card is showing, which says when.
 */
export const TodayLine = memo(function TodayLine({ hourly: forecast, liveCode = null, daily, current, yesterday, timezone, unit, units, airQuality, colorCode = true, pageColors = true, place = null, rainSaid = false }) {
  const mono = !colorCode
  const { todayStr, hourStr, nowIso } = placeNow(timezone)
  const nowHour = Number(hourStr)
  // The hour under way goes by the weather now, as the reading above does.
  const hourly = useMemo(
    () => hourlyAsNow(forecast, forecast?.time?.indexOf(`${todayStr}T${hourStr}:00`) ?? -1, liveCode),
    [forecast, todayStr, hourStr, liveCode],
  )

  // The page a tapped chip opens, holding what the chip stood for at the time.
  const [page, setPage] = useState(null)
  const [closing, setClosing] = useState(false)
  const timer = useRef(null)
  const closePage = useCoverHistory(page !== null && !closing, () => {
    setClosing(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { setPage(null); setClosing(false) }, PAGE_OUT_MS)
  })
  const openPage = (snap) => {
    clearTimeout(timer.current)
    setClosing(false)
    setPage(snap)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!page) return
    const onKey = (e) => { if (e.key === 'Escape') closePage() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  const win = todayWindow(hourly, todayStr, hourStr)
  const hazards = win ? dayHazards(hourly, win, { aqHourly: airQuality?.hourly, fmt: hazardFmt(unit, units) })
    .filter(h => LEVEL_LOOK[h.level]).slice(0, HAZARDS_MAX) : []
  const say = rainSaid ? null
    : buildBriefing({ hourly, daily, yesterday, current, todayStr, nowHour, day: 'today', liveCode })?.wet
  if (!say && !hazards.length && !page) return null

  const night = nowHour >= 18
  // Said short, so two chips fit side by side.
  const whenShort = (when) => (when === 'Rest of the day' ? (night ? 'tonight' : 'today') : lowerFirst(when))
  const snap = {
    kind: 'hazard', live: true, dateStr: todayStr, win, fromHour: nowHour, nowIso,
    hourly, daily, aqHourly: airQuality?.hourly, place, timezone,
  }
  return (
    <div className="card brief-card brief-card--lean">
      {(say || hazards.length > 0) && (
        <div className="brief-pane">
          {say && <p className="brief-lean-text">{say}</p>}
          {hazards.length > 0 && (
            <ul className="brief-chips">
              {hazards.map(h => {
                const Icon = hazardIcon(h, night)
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      className={`brief-chip brief-chip--open${mono ? '' : ` brief-chip--${LEVEL_LOOK[h.level]} brief-chip--solid`}`}
                      aria-haspopup="dialog"
                      onClick={() => openPage({ ...snap, item: h, title: h.label, Icon, color: LEVEL_COLOR[h.level] })}
                    >
                      {/* Smaller inside a colored spot, which makes up the rest. */}
                      <Icon size={mono ? 16 : 14} aria-hidden="true" />
                      {h.label} {whenShort(h.when)}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      {page && (
        <DetailCover
          variant="details"
          closing={closing}
          title={page.title}
          icon={<page.Icon size={28} />}
          onClose={closePage}
          bodyClass="detail-cover-body--hazard"
        >
          <ChipDetails snap={page} unit={unit} units={units} mono={!pageColors} />
        </DetailCover>
      )}
    </div>
  )
})
