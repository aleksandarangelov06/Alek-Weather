import { useState } from 'react'
import { HourChart } from './ChipCharts'
import { hourLabel } from './web/webData'
import { ACTIVITIES, activityWindow, bestTime, rateActivities, scoreColor, scoreLabel } from '../utils/todayOutlook'
import './ChipDetails.css'

const ROUGH = 5 // under this ("Poor" or worse) even the best hours aren't worth pointing to

// "2 to 5 PM", "11 AM to 1 PM"
function span(from, to) {
  const [a, b] = [hourLabel(from), hourLabel(to)]
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`
}

function lead(best, hourly, win, { outside, overall }) {
  const all = `${win.tomorrow ? 'Tomorrow' : 'Today'} is ${overall} out of 10 overall.`
  if (best.score < ROUGH) return { text: 'No good time to be outdoors.', note: `${outside.reason}. ${all}` }
  if (best.steady) return { text: `Any time ${win.tomorrow ? 'tomorrow' : 'today'} is about as good.`, note: all }
  const from = hourly.time[best.start], to = hourly.time[best.end]
  return {
    text: !win.tomorrow && best.start === win.start ? `Best now, until ${hourLabel(to)}.` : `Best from ${span(from, to)}.`,
    note: all,
  }
}

/**
 * Activities: the best hours to go out, then each activity's score. Tapping one draws its
 * hours. It opens on today, or on tomorrow once there's hardly any of today left.
 */
export function ActivitiesPage({ hourly, aqHourly, todayStr, nowHour, mono }) {
  const wins = {
    today: activityWindow(hourly, { todayStr, nowHour }),
    tomorrow: activityWindow(hourly, { todayStr, nowHour, tomorrow: true }),
  }
  const [picked, setPicked] = useState(null)
  const [act, setAct] = useState('outside')
  const day = picked && wins[picked] ? picked : wins.today ? 'today' : 'tomorrow'
  const win = wins[day]
  const ratings = rateActivities(hourly, win, aqHourly)
  if (!ratings) return null

  const { text, note } = lead(bestTime(ratings), hourly, win, ratings)
  const ink = (score) => (mono ? 'var(--text-primary)' : scoreColor(score))
  const rows = ratings[act].hours.map((raw, i) => {
    const value = Math.round(raw)
    const time = hourly.time[win.start + i]
    return { key: time, time, now: day === 'today' && i === 0, on: true, value, label: scoreLabel(value), color: ink(value) }
  })

  return (
    <>
      <div className={`glance-switch wear-switch${day === 'tomorrow' ? ' glance-switch--tomorrow' : ''}`} role="group" aria-label="Day to show">
        <span className="glance-switch-pill" aria-hidden="true" />
        {[['today', 'Today'], ['tomorrow', 'Tomorrow']].map(([id, label]) => (
          <button key={id} type="button" className="glance-switch-btn" onClick={() => setPicked(id)} aria-pressed={day === id} disabled={!wins[id]}>
            {label}
          </button>
        ))}
      </div>
      <div>
        <p className="wear-lead">{text}</p>
        <p className="wear-note">{note}</p>
      </div>
      <div className="act-picks" role="group" aria-label="Activity to show">
        {ACTIVITIES.map(({ id, label }) => {
          const { score, reason } = ratings[id]
          return (
            <button
              key={id} type="button" className="act-pick" aria-pressed={act === id} onClick={() => setAct(id)}
              aria-label={`${label}: ${score} out of 10, ${reason}`}
            >
              <span className="act-pick-name">{label}</span>
              <span className="act-pick-score" style={{ color: ink(score) }}>{score}</span>
              <span className="act-pick-why">{reason}</span>
            </button>
          )
        })}
      </div>
      <HourChart
        key={`${day}-${act}`}
        title={ACTIVITIES.find(a => a.id === act).label} max={10} color={ink(ratings[act].score)}
        rows={rows} end={{ time: hourly.time[win.end], value: rows.at(-1).value }}
        day="Out of 10" format={v => `${v} out of 10`} short={v => String(v)}
      />
    </>
  )
}
