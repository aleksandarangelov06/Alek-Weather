import { describe, it, expect } from 'vitest'
import { assertOpenMeteoQuota, clearOpenMeteoBlock, noteOpenMeteo429, openMeteoBlockedUntil, QuotaError } from './openMeteoQuota'

const limited = { json: async () => ({ reason: 'Hourly API request limit exceeded.' }) }

describe('request limits', () => {
  it('keeps the averages and the forecast apart', async () => {
    await expect(noteOpenMeteo429(limited, 'archive')).rejects.toThrow(QuotaError)
    expect(() => assertOpenMeteoQuota('archive')).toThrow(QuotaError)
    expect(() => assertOpenMeteoQuota()).not.toThrow()
    await expect(noteOpenMeteo429(limited)).rejects.toThrow(QuotaError)
    expect(() => assertOpenMeteoQuota()).toThrow(QuotaError)
    clearOpenMeteoBlock()
    expect(openMeteoBlockedUntil()).toBeNull()
    expect(openMeteoBlockedUntil('archive')).not.toBeNull()
  })
})
