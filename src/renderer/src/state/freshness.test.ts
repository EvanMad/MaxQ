import { describe, expect, it } from 'vitest'
import { linkLevel } from './freshness'
import { msSince } from './telemetry'

describe('linkLevel', () => {
  it('goes late, then lost, at the times the tracker sets', () => {
    const timing = { lateMs: 5000, lostMs: 15_000 }
    expect([0, 4999, 5000, 14_999, 15_000].map(ms => linkLevel(ms, timing))).toEqual(['live', 'live', 'late', 'late', 'lost'])
  })
})

describe('msSince', () => {
  it('is the time between two receive times, across midnight', () => {
    expect(msSince('13:48:36.000', '13:49:46.500')).toBe(70_500)
    expect(msSince('23:59:59.000', '00:00:01.000')).toBe(2000)
  })
  it('is zero, not a day, when the clocks differ slightly', () => {
    expect(msSince('12:00:01.000', '12:00:00.000')).toBe(0)
  })
  it('measures from now by default', () => {
    const ago = new Date(Date.now() - 20_000).toISOString().slice(11, 23)
    expect(Math.abs(msSince(ago) - 20_000)).toBeLessThan(1000)
  })
})
