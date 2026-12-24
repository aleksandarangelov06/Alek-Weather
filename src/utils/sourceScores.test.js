import { describe, expect, it } from 'vitest'
import { gaugeWorks, leaders, readReports, scoreSources } from './sourceScores'

const HOUR = 3600000
const start = Date.parse('2026-12-01T00:00:00Z')

describe('readReports', () => {
  it('takes the report nearest each hour, and leaves out what it is missing', () => {
    const got = readReports([
      'station,valid,lon,lat,elevation,tmpf,p01i',
      'ORD,2026-12-01 00:51,-87.9,41.9,205.00,34.00,0.02',
      'ORD,2026-12-01 01:10,-87.9,41.9,205.00,30.00,0.00',
      'ORD,2026-12-01 01:30,-87.9,41.9,205.00,31.00,0.00',
      'MDW,2026-12-01 00:53,-87.7,41.7,186.00,35.00,',
    ].join('\n'))
    expect([...got.ORD.temps]).toEqual([[start + HOUR, 34]])
    expect([...got.ORD.rain]).toEqual([[start + HOUR, 0.02]])
    expect(got.MDW.temps.size).toBe(1)
    expect(got.MDW.rain.size).toBe(0)
    expect(readReports('Too many requests')).toEqual({})
  })
})

describe('scoreSources', () => {
  const at = Array.from({ length: 900 }, (_, i) => start + i * HOUR)
  const wetAt = (i) => i % 20 === 10 // 45 hours
  const station = { temps: new Map(at.map((t) => [t, 50])), rain: new Map(at.map((t, i) => [t, wetAt(i) ? 0.1 : 0])) }
  const hourly = {
    time: at.map((t) => new Date(t).toISOString().slice(0, 16)),
    temperature_2m_previous_day1_ncep_nbm_conus: at.map((_, i) => [52, 47, 54, 45][i % 4]),
    precipitation_previous_day1_ncep_nbm_conus: at.map((_, i) => (wetAt(i - 1) ? 0.1 : 0)), // all an hour late
    temperature_2m_previous_day1_ecmwf_ifs: at.map((_, i) => (i < 50 ? 50 : null)),
    precipitation_previous_day1_ecmwf_ifs: at.map((_, i) => (i % 20 === 0 ? 0.1 : 0)), // all ten hours off
  }

  it('counts the hours within three degrees either way, with nothing from too few hours', () => {
    const scores = scoreSources(hourly, station)
    expect(scores.auto.temp).toBe(0.5)
    expect(scores.ecmwf.temp).toBe(null)
    expect(scores.gem).toEqual({ temp: null, rain: null })
  })

  it('lets rain be an hour off, and counts rain that never came', () => {
    const scores = scoreSources(hourly, station)
    expect(scores.auto.rain).toEqual({ wet: 45, caught: 45, falseAlarms: 0, skill: 1 })
    expect(scores.ecmwf.rain).toEqual({ wet: 45, caught: 0, falseAlarms: 45, skill: 0 })
  })

  it('leaves out light rain of Automatic’s that the other models do not have', () => {
    const everyTen = (inches) => at.map((_, i) => (i % 20 === 0 ? inches : 0))
    const said = (nws, wetModels) => ({
      time: hourly.time,
      precipitation_previous_day1_ncep_nbm_conus: everyTen(nws),
      ...Object.fromEntries(['ecmwf_ifs', 'gfs_seamless', 'icon_seamless', 'gem_seamless', 'ukmo_seamless']
        .map((m, k) => [`precipitation_previous_day1_${m}`, everyTen(k < wetModels ? 0.02 : 0)])),
    })
    const falseAlarms = (...args) => scoreSources(said(...args), station).auto.rain.falseAlarms
    expect(falseAlarms(0.02, 1)).toBe(0)
    expect(falseAlarms(0.02, 2)).toBe(45)
    expect(falseAlarms(0.2, 0)).toBe(45)
  })

  it('has no rain score from a dry spell', () => {
    expect(scoreSources(hourly, { ...station, rain: new Map(at.map((t) => [t, 0])) }).auto.rain).toBe(null)
  })
})

describe('gaugeWorks', () => {
  const at = Array.from({ length: 900 }, (_, i) => start + i * HOUR)
  const rain = (inches) => at.map((_, i) => (i % 20 === 0 ? inches : 0))
  const hourly = {
    time: at.map((t) => new Date(t).toISOString().slice(0, 16)),
    precipitation_previous_day1_ncep_nbm_conus: rain(0.1),
    precipitation_previous_day1_ecmwf_ifs: rain(0.12),
    precipitation_previous_day1_gfs_seamless: rain(0.5), // one wild model doesn't decide it
  }
  const gauge = (inches) => ({ rain: new Map(at.map((t, i) => [t, rain(inches)[i]])) })
  it('doubts one that measures under half of what was forecast', () => {
    expect(gaugeWorks(hourly, gauge(0.1))).toBe(true)
    expect(gaugeWorks(hourly, gauge(0.07))).toBe(true)
    expect(gaugeWorks(hourly, gauge(0.01))).toBe(false)
  })
  it('has no quarrel with a dry spell', () => {
    expect(gaugeWorks({ time: hourly.time, precipitation_previous_day1_ecmwf_ifs: rain(0) }, gauge(0))).toBe(true)
  })
})

describe('leaders', () => {
  const s = (temp, skill) => ({ temp, rain: skill == null ? null : { skill } })
  it('names the best at each, and which are clear of Automatic', () => {
    expect(leaders({ auto: s(0.6, 0.5), noaa: s(0.8, 0.4), ukmo: s(0.5, 0.55) }))
      .toEqual({ temp: 'noaa', rain: 'ukmo', clear: { temp: 'noaa', rain: null } })
    expect(leaders({ noaa: s(0.8, null) })).toEqual({ temp: 'noaa', rain: null, clear: { temp: null, rain: null } })
    expect(leaders(null)).toEqual({ temp: null, rain: null, clear: { temp: null, rain: null } })
  })
})
