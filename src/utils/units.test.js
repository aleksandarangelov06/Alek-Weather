import { describe, expect, it } from 'vitest'
import { DEFAULT_UNITS, UNIT_GROUPS, UNIT_GROUP_KEYS, UNIT_SYSTEMS, unitSystemOf } from './units'

describe('unitSystemOf', () => {
  it('names a system only when every unit is that system\'s', () => {
    expect(unitSystemOf('F', DEFAULT_UNITS)).toBe('imperial')
    expect(unitSystemOf('C', UNIT_SYSTEMS.metric)).toBe('metric')
    expect(unitSystemOf('C', DEFAULT_UNITS)).toBe(null)
    expect(unitSystemOf('C', { ...UNIT_SYSTEMS.metric, wind: 'mph' })).toBe(null)
  })

  it('has a real option for every group', () => {
    for (const system of Object.values(UNIT_SYSTEMS)) {
      for (const g of UNIT_GROUP_KEYS) expect(UNIT_GROUPS[g].options.map((o) => o.value)).toContain(system[g])
    }
  })
})
