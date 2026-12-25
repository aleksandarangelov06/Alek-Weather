import { afterEach, describe, expect, it, vi } from 'vitest'
import { RELEASES, releasesFor } from './patchNotes'
import { ANDROID_VERSION, APP_VERSION } from './version'
import { isNewer, markVersionSeen, readUpdate } from './versionSeen'

describe('patch notes', () => {
  it('has notes for the current versions, at the top', () => {
    expect(releasesFor('web')[0].version).toBe(APP_VERSION)
    expect(releasesFor('android')[0].version).toBe(ANDROID_VERSION)
  })

  it.each(['web', 'android'])('has a few for every %s release, newest first', (platform) => {
    const list = releasesFor(platform)
    list.forEach((r, i) => {
      expect(r.notes.length).toBeGreaterThan(0)
      expect(r.notes.length).toBeLessThanOrEqual(10)
      if (i) expect(isNewer(list[i - 1].version, r.version)).toBe(true)
    })
  })

  it('keeps each platform’s own notes to it', () => {
    const releases = [{ date: '2026-01-01', web: '2.0', android: '1.0', notes: [{ text: 'a' }, { text: 'b', on: 'web' }, { text: 'c', on: 'android' }] }, { date: '2025-12-01', android: '0.9', notes: [{ text: 'd' }] }]
    expect(releasesFor('web', releases).map((r) => r.notes)).toEqual([['a', 'b']])
    expect(releasesFor('android', releases).map((r) => r.notes)).toEqual([['a', 'c'], ['d']])
    expect(RELEASES.flatMap((r) => r.notes).every((n) => [undefined, 'web', 'android'].includes(n.on))).toBe(true)
  })
})

describe('readUpdate', () => {
  const stub = (store) => vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v } })
  afterEach(() => vi.unstubAllGlobals())

  it('says nothing the first time the app is open, then notices the next version', () => {
    stub({})
    expect(readUpdate('3.3', 'android')).toBe(null)
    expect(readUpdate('3.3', 'android')).toBe(null)
    expect(readUpdate('3.10', 'android')).toBe('3.10')
  })

  it('notices for someone who used the app before it kept track', () => {
    stub({ 'alek-weather-readings-index': '[]' })
    expect(readUpdate('3.2', 'android')).toBe(null)
    expect(readUpdate('3.3', 'android')).toBe('3.3')
  })

  it('says it once', () => {
    stub({ 'alek-weather-version-seen': '3.2' })
    expect(readUpdate('3.3', 'android')).toBe('3.3')
    markVersionSeen('3.3')
    expect(readUpdate('3.3', 'android')).toBe(null)
    expect(readUpdate('3.2', 'android')).toBe(null)
  })
})
