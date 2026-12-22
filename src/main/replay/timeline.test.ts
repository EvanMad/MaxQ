import { describe, expect, it } from 'vitest'
import { reperix } from '@shared/drivers/reperix'
import { SESSION_BREAK_MS, isPlayableHex, playbackOffsets, receivedAtTimes, timeOfDayMs } from './timeline'

const HEX = '2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000'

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

describe('playbackOffsets', () => {
  const ts = (...t: string[]) => t.map(x => ({ ts: x }))

  it('keeps short gaps as recorded', () => {
    expect(playbackOffsets(ts('10:00:00.000', '10:00:00.600', '10:00:01.300'))).toEqual([0, 600, 1300])
  })

  it('keeps a loss of signal at its real length', () => {
    expect(playbackOffsets(ts('10:00:00.000', '10:00:38.000', '10:09:38.000'))).toEqual([0, 38_000, 578_000])
  })

  it('skips the break between sessions', () => {
    expect(playbackOffsets(ts('10:00:00.000', '13:00:00.000', '13:00:00.500'))).toEqual([0, SESSION_BREAK_MS, SESSION_BREAK_MS + 500])
  })

  it('treats a clock that goes backwards as passing midnight', () => {
    expect(playbackOffsets(ts('23:59:59.500', '00:00:00.100'))).toEqual([0, 600])
  })

  it('plays frames with unreadable timestamps straight after the one before', () => {
    expect(playbackOffsets(ts('10:00:00.000', 'garbage', '10:00:01.000'))).toEqual([0, 0, 1000])
  })
})

describe('isPlayableHex', () => {
  it('needs a whole number of bytes, all hex, at least a full struct', () => {
    expect(isPlayableHex(HEX, reperix)).toBe(true)
    expect(isPlayableHex(HEX.slice(0, 78), reperix)).toBe(false)
    expect(isPlayableHex(HEX + 'A', reperix)).toBe(false)
    expect(isPlayableHex(HEX.replace('A', 'G'), reperix)).toBe(false)
  })
})

describe('receivedAtTimes', () => {
  const ts = (...t: string[]) => t.map(x => ({ ts: x }))

  it('dates frames from the flight start', () => {
    expect(receivedAtTimes('2026-06-19T13:22:30.000Z', ts('13:22:33.958', '13:54:37.179'))).toEqual([
      '2026-06-19T13:22:33.958Z',
      '2026-06-19T13:54:37.179Z',
    ])
  })

  it('moves to the next day when the clock passes midnight', () => {
    expect(receivedAtTimes('2026-06-19T23:59:00.000Z', ts('23:59:59.500', '00:00:00.250', '00:00:01.000'))).toEqual([
      '2026-06-19T23:59:59.500Z',
      '2026-06-20T00:00:00.250Z',
      '2026-06-20T00:00:01.000Z',
    ])
  })

  it('puts a first frame received after midnight on the next day', () => {
    expect(receivedAtTimes('2026-06-19T23:59:50.000Z', ts('00:00:05.000'))).toEqual(['2026-06-20T00:00:05.000Z'])
  })

  it('tolerates a first frame stamped slightly before the start', () => {
    expect(receivedAtTimes('2026-06-19T10:00:00.000Z', ts('09:59:59.000'))).toEqual(['2026-06-19T09:59:59.000Z'])
  })

  it('gives null for unreadable times or start', () => {
    expect(receivedAtTimes('2026-06-19T10:00:00.000Z', ts('garbage', '10:00:01.000'))).toEqual([
      null,
      '2026-06-19T10:00:01.000Z',
    ])
    expect(receivedAtTimes('not a date', ts('10:00:00.000'))).toEqual([null])
  })
})
