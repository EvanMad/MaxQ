import { describe, expect, it } from 'vitest'
import type { Packet } from './packet'
import { reperixPosition } from './reperix'

const packet = (gpsState: number, gpsSats: number, gpsLat = 58.6, gpsLng = -4.9) => ({ gpsLat, gpsLng, gpsState, gpsSats }) as Packet

describe('reperixPosition', () => {
  it('tells a fix from an estimate', () => {
    expect(reperixPosition(packet(3, 12))).toEqual({ lat: 58.6, lng: -4.9, source: 'gps' })
    expect(reperixPosition(packet(1, 0))).toEqual({ lat: 58.6, lng: -4.9, source: 'estimated' })
  })
  it('has no position at 0,0, whatever the state', () => {
    expect(reperixPosition(packet(1, 0, 0, 0))).toBeNull()
    expect(reperixPosition(packet(3, 5, 0, 0))).toBeNull()
  })
})
