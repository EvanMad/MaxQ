import { describe, expect, it } from 'vitest'
import { receiveTimestamp, timeOfDayMs } from './time'

describe('timeOfDayMs', () => {
  it('parses the stored timestamp format', () => {
    expect(timeOfDayMs('14:03:40.874')).toBe(((14 * 60 + 3) * 60 + 40.874) * 1000)
    expect(timeOfDayMs('00:00:00')).toBe(0)
  })
  it('rejects anything else', () => {
    expect(timeOfDayMs('2026-07-14T14:03:40Z')).toBeNull()
    expect(timeOfDayMs('')).toBeNull()
  })
})

describe('receiveTimestamp', () => {
  it('is the UTC time of day, whatever the time zone', () => {
    expect(receiveTimestamp(new Date('2026-07-14T14:03:40.874Z'))).toBe('14:03:40.874')
    expect(receiveTimestamp(new Date('2026-07-14T00:30:00+01:00'))).toBe('23:30:00.000')
  })
})
