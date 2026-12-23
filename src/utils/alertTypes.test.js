import { describe, expect, it, vi } from 'vitest'
import { askAgain, countAlertTypes, isMarineAlert, isMinorAlert } from './alertTypes'

describe('countAlertTypes', () => {
  it('counts alerts by type and puts the most serious first', () => {
    const rows = [
      { prod_type: 'Flood Watch', cap_id: 'a' },
      { prod_type: 'Tornado Warning', cap_id: 'b' },
      { prod_type: 'Flood Watch', cap_id: 'c' },
      { prod_type: null, cap_id: 'd' },
    ]
    expect(countAlertTypes(rows)).toEqual([{ name: 'Tornado Warning', n: 1 }, { name: 'Flood Watch', n: 2 }])
  })
})

describe('askAgain', () => {
  it('tries again after a failure', async () => {
    const ask = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue('ok')
    await expect(askAgain(ask, { waitMs: 0 })).resolves.toBe('ok')
    expect(ask).toHaveBeenCalledTimes(2)
  })
  it('gives up after the last try', async () => {
    const ask = vi.fn().mockRejectedValue(new Error('no'))
    await expect(askAgain(ask, { waitMs: 0 })).rejects.toThrow('no')
    expect(ask).toHaveBeenCalledTimes(3)
  })
})

describe('isMarineAlert', () => {
  it('knows the alerts for boats', () => {
    for (const n of ['Gale Watch', 'Storm Warning', 'Small Craft Advisory', 'Special Marine Warning']) expect(isMarineAlert(n)).toBe(true)
  })
  it('leaves the storms on land alone', () => {
    for (const n of ['Winter Storm Warning', 'Severe Thunderstorm Warning', 'Tropical Storm Watch', 'Coastal Flood Watch', 'Hurricane Warning']) expect(isMarineAlert(n)).toBe(false)
  })
})

describe('isMinorAlert', () => {
  it('is anything short of a warning or watch', () => {
    expect(isMinorAlert('Wind Advisory')).toBe(true)
    expect(isMinorAlert('Special Weather Statement')).toBe(true)
    expect(isMinorAlert('Flood Watch')).toBe(false)
    expect(isMinorAlert('Tornado Warning')).toBe(false)
  })
})
