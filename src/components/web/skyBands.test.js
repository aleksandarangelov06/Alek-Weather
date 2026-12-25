import { describe, expect, it } from 'vitest'
import { skyBands } from './skyBands'

const hours = (...list) => list.flatMap(([code, n, pop = 0, extra]) => Array.from({ length: n }, () => ({ code, pop, night: false, ...extra })))
const say = (list) => skyBands(list).map((r) => `${r.label} ${r.end - r.start}`)

describe('skyBands', () => {
  it('names each stretch once', () => {
    expect(say(hours([3, 5], [2, 3], [0, 4], [0, 2, 0, { night: true }]))).toEqual(['Overcast 5', 'Partly Cloudy 3', 'Sunny 4', 'Clear 2'])
  })
  it('keeps rain that is only possible apart from rain that is likely', () => {
    expect(say(hours([3, 3], [63, 2, 30], [63, 3, 80]))).toEqual(['Overcast 3', 'Maybe rain 2', 'Moderate Rain 3'])
    expect(say(hours([3, 3], [73, 2, 30]))).toEqual(['Overcast 3', 'Maybe snow 2'])
  })
  it('takes rain that is falling now as it is', () => {
    expect(say(hours([63, 1, 10, { live: true }], [3, 4]))).toEqual(['Moderate Rain 1', 'Overcast 4'])
  })
})
