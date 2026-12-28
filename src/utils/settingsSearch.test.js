import { describe, expect, it } from 'vitest'
import { searchSettings, settingsIndex, webSettingsIndex } from './settingsSearch'

const ALL = {
  app: true, notifying: true, nearby: true, tilt: true, effects: true, style: 'default', appIcon: true,
  coloring: true, colorTemps: true, sources: true, storm: true, enhanced: true, tiles: true,
  updates: true, whatsNew: true, help: true,
}
const find = (query, on = ALL) => searchSettings(settingsIndex(on), query)
const names = (query, on) => find(query, on).map((e) => e.label)

describe('settings search', () => {
  it('finds a setting by the start of its name, whatever the case', () => {
    expect(names('GYRO')).toEqual(['Gyroscope Tilt'])
    expect(names('  quiet ')).toEqual(['Quiet Hours'])
    expect(names('whats new')).toEqual(['What’s New'])
  })
  it('finds one by another name for it', () => {
    expect(names('vibration')).toEqual(['Haptics'])
    expect(names('dark mode')).toEqual(['Theme'])
    expect(names('celsius')).toEqual(['Temperature'])
    expect(names('km/h')).toEqual(['Wind'])
  })
  it('puts the settings named so ahead of the ones only related', () => {
    expect(names('accuracy')[0]).toBe('Enhanced Accuracy')
    expect(names('notif')[0]).toBe('Notifications')
  })
  it('finds the radar’s switch on the Sources page', () => {
    expect(find('radar')[0]).toMatchObject({ label: 'Enhanced Accuracy', view: 'sources' })
  })
  it('needs every word, and gives nothing for an empty or unknown search', () => {
    expect(names('icon style')).toEqual(['Icon Style'])
    expect(names('icon zebra')).toEqual([])
    expect(names('   ')).toEqual([])
  })
  it('leaves out what this device has no setting for', () => {
    expect(names('haptics', { ...ALL, app: false })).toEqual([])
    expect(names('gyro', { ...ALL, tilt: false })).toEqual([])
    expect(names('theme color')).toEqual([])
    expect(names('theme color', { ...ALL, style: 'android' })).toEqual(['Theme Color'])
  })
  it('offers the widgets’ battery setting only while the phone may stop them', () => {
    expect(names('battery')).toEqual([])
    expect(names('battery', { ...ALL, widgetsHeld: true })).toEqual(['Keep Widgets Updated'])
  })
  it('covers the Web style with its own names and sections', () => {
    const web = (query, on) => searchSettings(webSettingsIndex({ ...ALL, styles: true, guides: true, ...on }), query)
    expect(web('dark mode')[0]).toMatchObject({ label: 'Color scheme', view: 'appearance' })
    expect(web('celsius').map((e) => e.label)).toEqual(['Temperature'])
    expect(web('gyro')).toEqual([])
    expect(web('sensitivity', { enhanced: false })[0].row).toBe('Enhanced accuracy')
    expect(web('quiet', { app: false })).toEqual([])
  })
  it('points at the switch that brings a hidden setting back', () => {
    expect(find('gyro', { ...ALL, effects: false })[0].row).toBe('Weather Effects')
    expect(find('quiet', { ...ALL, notifying: false })[0].row).toBe('Notifications')
    expect(find('sensitivity', { ...ALL, enhanced: false })[0].row).toBe('Enhanced Accuracy')
    expect(find('gyro')[0].row).toBeUndefined()
  })
})
