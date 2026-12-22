import { describe, expect, it, vi } from 'vitest'
import { askAgain, countAlertTypes } from './alertTypes'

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
