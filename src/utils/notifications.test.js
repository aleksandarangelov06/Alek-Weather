import { describe, it, expect } from 'vitest'
import { notificationPlace, notificationTargetPlace, samePlace, summaryTimeLabel, SUMMARY_TIMES, DEFAULT_SUMMARY_AT, DEFAULT_QUIET, readQuiet, minutesToTime, timeToMinutes } from './notifications'

const HOME = { name: 'Home', latitude: 39.5, longitude: -76.3 }
const SAVED = { name: 'Saved', latitude: 40.7, longitude: -74.0 }
const BROWSED = { name: 'Browsed', latitude: 51.5, longitude: -0.1 }

describe('notificationPlace', () => {
  it('stays on Home while another city is on screen', () => {
    expect(notificationPlace({ home: HOME, cities: [SAVED], location: BROWSED })).toBe(HOME)
  })

  it('uses the first saved place when there is no Home', () => {
    expect(notificationPlace({ home: null, cities: [SAVED], location: BROWSED })).toBe(SAVED)
  })

  it('falls back to the place on screen with nothing saved', () => {
    expect(notificationPlace({ home: null, cities: [], location: BROWSED })).toBe(BROWSED)
  })

  it('is null on the splash with nothing saved, which the shell reads as "keep"', () => {
    expect(notificationPlace({ home: null, cities: [], location: null })).toBeNull()
  })
})

describe('samePlace', () => {
  it('matches by coordinates, whatever the names', () => {
    expect(samePlace(HOME, { name: 'Bel Air, MD', latitude: 39.5, longitude: -76.3 })).toBe(true)
  })

  it('accepts the lat/lon a notification carries', () => {
    expect(samePlace(HOME, { lat: 39.50004, lon: -76.29996 })).toBe(true)
  })

  it('tells nearby but different places apart', () => {
    expect(samePlace(HOME, { latitude: 39.52, longitude: -76.3 })).toBe(false)
  })

  it('is false when either side is missing', () => {
    expect(samePlace(HOME, null)).toBe(false)
    expect(samePlace(null, HOME)).toBe(false)
  })
})

describe('notificationTargetPlace', () => {
  it('opens Home itself when the notification was about Home', () => {
    expect(notificationTargetPlace({ kind: 'rain', lat: 39.5, lon: -76.3 }, { home: HOME, cities: [SAVED] })).toBe(HOME)
  })

  it('finds a saved place', () => {
    expect(notificationTargetPlace({ kind: 'alert', lat: 40.7, lon: -74.0 }, { home: HOME, cities: [SAVED] })).toBe(SAVED)
  })

  it('builds a place from the notification when it is neither', () => {
    expect(notificationTargetPlace({ kind: 'tomorrow', lat: 51.5, lon: -0.1, name: 'London' }, { home: null, cities: [] }))
      .toEqual({ name: 'London', latitude: 51.5, longitude: -0.1 })
  })

  it('is null without coordinates', () => {
    expect(notificationTargetPlace({ kind: 'rain' }, { home: HOME, cities: [] })).toBeNull()
  })
})

describe('summary times', () => {
  it('labels whole hours the way the picker shows them', () => {
    expect(summaryTimeLabel(17 * 60)).toBe('5 PM')
    expect(summaryTimeLabel(12 * 60)).toBe('12 PM')
    expect(summaryTimeLabel(0)).toBe('12 AM')
    expect(summaryTimeLabel(18 * 60 + 30)).toBe('6:30 PM')
  })

  it('offers the default', () => {
    expect(SUMMARY_TIMES).toContain(DEFAULT_SUMMARY_AT)
  })
})

describe('quiet hours', () => {
  it('round-trips a time input', () => {
    expect(minutesToTime(22 * 60 + 5)).toBe('22:05')
    expect(timeToMinutes('07:30')).toBe(450)
    expect(timeToMinutes('')).toBeNull()
  })

  it('falls back to the default on anything unreadable', () => {
    expect(readQuiet(null)).toEqual(DEFAULT_QUIET)
    expect(readQuiet('{"start":-1,"end":5}')).toEqual(DEFAULT_QUIET)
    expect(readQuiet('{"on":false,"start":0,"end":300}')).toEqual({ on: false, start: 0, end: 300 })
  })
})
