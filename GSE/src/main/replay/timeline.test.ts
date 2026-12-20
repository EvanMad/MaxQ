import { describe, expect, it } from 'vitest'
import { MAX_GAP_MS, framesFromCsv, isPlayableHex, parseCsv, playbackOffsets, timeOfDayMs } from './timeline'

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

  it(`shortens gaps longer than ${MAX_GAP_MS} ms`, () => {
    expect(playbackOffsets(ts('10:00:00.000', '13:00:00.000', '13:00:00.500'))).toEqual([0, MAX_GAP_MS, MAX_GAP_MS + 500])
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
    expect(isPlayableHex(HEX)).toBe(true)
    expect(isPlayableHex(HEX.slice(0, 78))).toBe(false)
    expect(isPlayableHex(HEX + 'A')).toBe(false)
    expect(isPlayableHex(HEX.replace('A', 'G'))).toBe(false)
  })
})

describe('parseCsv', () => {
  it('handles quotes, embedded commas, escaped quotes and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']])
  })
  it('ignores blank lines', () => {
    expect(parseCsv('a\n\nb\n')).toEqual([['a'], ['b']])
  })
})

describe('framesFromCsv', () => {
  it('reads the export_csv.py format', () => {
    const csv = `ts,rssi,snr,uid,message,raw_hex\n14:03:40.874,-85,6,547,"A, B",${HEX}\n14:03:41.429,,,547,A,${HEX}\n`
    expect(framesFromCsv(csv)).toEqual([
      { id: 1, ts: '14:03:40.874', raw_hex: HEX, rssi: -85, snr: 6 },
      { id: 2, ts: '14:03:41.429', raw_hex: HEX, rssi: null, snr: null },
    ])
  })

  it('skips rows without a playable payload', () => {
    expect(framesFromCsv(`ts,raw_hex\n10:00:00.000,1234\n10:00:01.000,${HEX}\n`)).toHaveLength(1)
  })

  it('explains what columns it needs', () => {
    expect(() => framesFromCsv('lat,lon\n1,2\n')).toThrow(/"ts" and "raw_hex"/)
  })
})
