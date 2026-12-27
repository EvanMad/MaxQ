import { describe, expect, it } from 'vitest'
import type { Device } from '@shared/device'
import { REPERIX } from '@shared/fixtures'
import { liveFreshness, replayFreshness, worstLevel } from './freshness'
import { HISTORY_LIMIT, addFrames, withDevices } from './telemetry'

const BOOSTER: Device = { id: 'f1', name: 'Booster', driver: 'fluctus', settings: {} }
const REPERIX_RAW = `RB${'00'.repeat(40)}|Grssi-60/Gsnr7`
const FLUCTUS_RAW = 'FB3E00070100BEDD01000000000000006C00AA89109CFF00650000000000000000000E53000000|Grssi-65/Gsnr6'
const row = (id: number, device: string, ts: string) => ({ id, device, ts, raw: device === 'f1' ? FLUCTUS_RAW : REPERIX_RAW })

const start = withDevices([REPERIX, BOOSTER])
const data = addFrames(start, [row(1, 'reperix', '10:00:00.000'), row(2, 'f1', '10:00:00.500'), row(3, 'reperix', '10:00:20.000')], 1000)

describe('telemetry', () => {
  it("keeps each device's frames apart", () => {
    expect(data.map(d => d.frames.map(f => [f.id, f.values.rssi]))).toEqual([[[1, -60], [3, -60]], [[2, -65]]])
  })

  it("leaves a device alone when a frame isn't from it", () => {
    const next = addFrames(data, [row(4, 'reperix', '10:00:21.000')], 2000)
    expect(next[1]).toBe(data[1])
    expect(next[0].lastReceived).toBe(2000)
    expect(addFrames(data, [row(5, 'unknown', '10:00:21.000')], 3000)).toEqual(data)
  })

  it('limits the history of each device, not of all together', () => {
    const many = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => row(10 + i, 'reperix', '10:01:00.000'))
    const next = addFrames(data, many, 5000)
    expect(next.map(d => d.frames.length)).toEqual([HISTORY_LIMIT, 1])
  })

  it('keeps frames when a device is renamed or another joins', () => {
    const next = withDevices([{ ...REPERIX, name: 'Nose' }, BOOSTER, { ...BOOSTER, id: 'f2' }], data)
    expect(next.map(d => [d.device.name, d.frames.length])).toEqual([['Nose', 2], ['Booster', 1], ['Booster', 0]])
  })
})

describe('freshness of several devices', () => {
  it('ages each on its own when live', () => {
    const later = addFrames(data, [row(4, 'reperix', '10:00:21.000')], 20_000)
    const [a, b] = later.map(d => liveFreshness(d, 20_100))
    expect([a.level, b.level]).toEqual(['live', 'lost'])
    expect(worstLevel([a, b])).toBe('lost')
    expect(liveFreshness(start[0], 20_000)).toMatchObject({ level: 'live', ageMs: null })
  })

  it('ages each by the recording, not by when it was loaded, in a replay', () => {
    const at = (silenceMs: number) => data.map(d => replayFreshness(d, data, { frameTime: '10:00:20.000', silenceMs }).ageMs)
    expect(at(0)).toEqual([0, 19_500])
    expect(at(3000)).toEqual([3000, 22_500])
  })
})
