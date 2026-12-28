import { describe, expect, it } from 'vitest'
import { buildLabel } from './build'

const at = new Date(2026, 11, 7, 9, 2, 5).getTime()

describe('the build label', () => {
  it('has the version, when it was made and the commit', () => {
    expect(buildLabel({ at, commit: '14d33f3', edited: false, local: false }, '4.1.6')).toBe('4.1.6 · 2026-12-07 09:02:05 · 14d33f3')
  })
  it('marks changes that are not committed, and the dev server', () => {
    expect(buildLabel({ at, commit: '14d33f3', edited: true, local: true }, '4.1.6')).toBe('4.1.6 · 2026-12-07 09:02:05 · 14d33f3+ · Local')
  })
  it('does without a commit', () => {
    expect(buildLabel({ at, commit: '', edited: false, local: false }, '4.1.6')).toBe('4.1.6 · 2026-12-07 09:02:05')
  })
})
