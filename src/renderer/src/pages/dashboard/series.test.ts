import { describe, expect, it } from 'vitest'
import type { ParsedFrame } from '@/state/telemetry'
import { SERIES, formatValue, frameTimes, latestValue, recent, recentTogether, seriesByKey, valueOf } from './series'

const frame = (id: number, timestamp: string): ParsedFrame =>
  ({ id, timestamp, values: { rssi: -90, snr: null } }) as unknown as ParsedFrame

describe('frameTimes', () => {
  it('reads HH:MM:SS.mmm as seconds', () => {
    expect(frameTimes([frame(1, '00:00:01.500'), frame(2, '01:02:03.250')])).toEqual([1.5, 3723.25])
  })
  it('carries on past midnight', () => {
    expect(frameTimes([frame(1, '23:59:59.000'), frame(2, '00:00:01.000')])).toEqual([86399, 86401])
  })
})

describe('recent', () => {
  const frames = ['10:00:00.000', '10:00:30.000', '10:01:00.000', '10:01:30.000'].map((t, i) => frame(i, t))
  it('keeps the frames within the window of the newest', () => {
    expect(recent(frames, 60).frames.map(f => f.id)).toEqual([1, 2, 3])
    expect(recent(frames, 10).frames.map(f => f.id)).toEqual([3])
  })
  it('keeps everything for a window of 0', () => {
    expect(recent(frames, 0).frames).toHaveLength(4)
    expect(recent([], 60)).toEqual({ frames: [], times: [] })
  })
})

describe('recentTogether', () => {
  it('puts devices on one clock, within the window of the newest from any, across midnight', () => {
    const a = [frame(1, '23:59:00.000'), frame(3, '23:59:50.000')]
    const b = [frame(2, '23:59:30.000'), frame(4, '00:00:10.000')]
    const [x, y] = recentTogether([a, b], 40)
    expect(x).toEqual({ frames: [a[1]], times: [86390] })
    expect(y).toEqual({ frames: b.slice(0), times: [86370, 86410] })
    expect(recentTogether([a, []], 0).map(d => d.frames.length)).toEqual([2, 0])
  })
})

describe('series', () => {
  it('have unique keys', () => {
    expect(new Set(SERIES.map(s => s.key)).size).toBe(SERIES.length)
  })
  it('fall back to the first for an unknown key', () => {
    expect(seriesByKey('nope').key).toBe('altitude')
  })
  it('format with their digits, and a dash for no value', () => {
    expect(formatValue(seriesByKey('battery'), 3.7)).toBe((3.7).toLocaleString(undefined, { minimumFractionDigits: 2 }))
    expect(formatValue(seriesByKey('snr'), null)).toBe('—')
    expect(valueOf(seriesByKey('rssi'), frame(1, '00:00:00.000'))).toBe(-90)
  })
  it('hold the last value sent only when intermittent', () => {
    const f = (maxSpeed: number | null, rssi: number | null) => ({ values: { maxSpeed, rssi } }) as unknown as ParsedFrame
    const frames = [f(754, -90), f(818, -91), f(null, null)]
    expect(latestValue(seriesByKey('maxSpeed'), frames)).toBe(818)
    expect(latestValue(seriesByKey('rssi'), frames)).toBeNull()
    expect(latestValue(seriesByKey('maxSpeed'), [])).toBeNull()
  })
})
