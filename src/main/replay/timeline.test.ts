import { describe, expect, it } from 'vitest'
import { SESSION_BREAK_MS, launchSpan, playbackOffsets, playedBy, receivedAtTimes, timeOfDayMs } from './timeline'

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

describe('playedBy', () => {
  it('counts the frames due by a time, those at that very time included', () => {
    expect([-1, 0, 5, 10, 99].map(ms => playedBy([0, 10, 10, 20], ms))).toEqual([0, 1, 1, 3, 4])
  })
})

describe('launchSpan', () => {
  /** One packet a second: `^` flying, `_` not, `?` doesn't say. */
  const span = (...said: string[]) => {
    const all = said.flatMap((s, d) => [...s].map((c, i) => ({ ms: i * 1000, device: String(d), packet: { flying: c === '?' ? null : c === '^' } })))
    all.sort((a, b) => a.ms - b.ms)
    return launchSpan(all as unknown as Parameters<typeof launchSpan>[0], all.map(f => f.ms), said.map((_, d) => ({ id: String(d) })))
  }

  it('runs from the last packet before launch to the first after landing', () => {
    expect(span('___^^^___')).toEqual({ startMs: 2000, endMs: 6000, landed: true })
  })
  it('ends with the last packet, not a landing, when the signal was lost in flight', () => {
    expect(span('___^^^')).toEqual({ startMs: 2000, endMs: 5000, landed: false })
  })
  it('is not fooled by one odd packet', () => {
    expect(span('_^____^^_^^__')).toEqual({ startMs: 5000, endMs: 11_000, landed: true })
    expect(span('_^____')).toBeNull()
    expect(span('??????')).toBeNull()
  })
  it('covers every device', () => {
    expect(span('__^^____', '___^^^^^')).toEqual({ startMs: 1000, endMs: 7000, landed: false })
    expect(span('__^^^^__', '___^^')).toEqual({ startMs: 1000, endMs: 6000, landed: true })
  })
})
