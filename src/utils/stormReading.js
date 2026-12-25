import { currentHourIndex, localNow, naiveMinutes } from '../components/web/webData'
import { stormBrief } from './stormBrief'
import { amountWords } from './stormSentence'

/** The storm's brief by the clock at the place, for the phone's cards. `now` is the minute clock. */
export function readStorm({ weather, alerts, liveCode, now }) {
  const { hourly, timezone } = weather
  const nowIso = localNow(timezone)
  const toMs = (iso) => Math.round(now / 60000 + naiveMinutes(iso) - naiveMinutes(nowIso)) * 60000
  return { nowIso, brief: stormBrief({ weather, alerts, liveCode, start: currentHourIndex(hourly, timezone), now, toMs }) }
}

/**
 * { date, words }: the official snow amount and the day it's for, so that day gives the same one
 * as the storm card. Null without one, or when the snow is split between days, which an alert's
 * single total can't be.
 */
export function officialSnowDay(brief, units) {
  const o = brief?.kind === 'snow' ? brief.official?.value : null
  if (!o || o.additional) return null
  const days = {}
  let all = 0
  for (const h of brief.hours) {
    if (!(h.snow > 0)) continue
    const date = h.from.slice(0, 10)
    days[date] = (days[date] ?? 0) + h.snow
    all += h.snow
  }
  const date = Object.keys(days).find((d) => days[d] >= all * 0.9)
  return date ? { date, words: amountWords(brief, units) } : null
}
