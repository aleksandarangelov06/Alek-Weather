import { describe, expect, it } from 'vitest'
import { alertSections } from './alertSections'

describe('alertSections', () => {
  it('sorts an advisory, leaving when and where to the full message', () => {
    expect(alertSections('* WHAT...First snow of the season expected. Total\nsnow accumulations of a coating to an inch.\n\n* WHERE...Northern Baltimore.\n\n* WHEN...Until 7 AM EST.\n\n* IMPACTS...Slippery roads.\n\n* ADDITIONAL DETAILS...Snow ends by dawn.')).toEqual({
      expect: ['First snow of the season expected. Total snow accumulations of a coating to an inch.'],
      impacts: ['Slippery roads.'],
      more: ['Snow ends by dawn.'],
    })
  })
  it('keeps where a warned storm is, and the towns in its path', () => {
    const s = alertSections('The National Weather Service in Norman has issued a\n\n* Tornado Warning for...\nCleveland County in central Oklahoma...\n\n* Until 1045 PM CDT.\n\n* At 1003 PM CDT, a tornado was located near Moore, moving east at 35 mph.\n\nHAZARD...Damaging tornado.\n\nSOURCE...Radar.\n\nIMPACT...Flying debris will be dangerous.\n\n* Locations impacted include...\nMoore and Norman.')
    expect(s.expect).toEqual(['At 1003 PM CDT, a tornado was located near Moore, moving east at 35 mph.', 'Damaging tornado.'])
    expect(s.impacts).toEqual(['Flying debris will be dangerous.'])
    expect(s.more).toEqual(['Locations impacted include... Moore and Norman.'])
  })
  it('leaves text without parts alone', () => {
    expect(alertSections('Dense fog is likely tonight.')).toBeNull()
    expect(alertSections(null)).toBeNull()
  })
})
