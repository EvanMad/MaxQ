import { describe, expect, it } from 'vitest'
import { hexToBytes } from '../../hex'
import { FIELD_DISPLAY, PACKET_FIELDS, PAYLOAD_MIN_BYTES, decodePayload, flightState } from './packet'

// Expected values come from decode_payload() in parser.py, an independent implementation.
const STANDBY_HEX = '2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000'
const GPS_FIX_HEX = '23020001FFCB51160000E44A7E037493B4FFFEFFFFFF0C00000052006300030B16670F000041000041000000'

describe('decodePayload', () => {
  it('decodes a standby packet', () => {
    expect(decodePayload(hexToBytes(STANDBY_HEX))).toEqual({
      uid: 547, fw: 256, rx: 0, timeMPU: 441052, status: 0,
      gpsLat: 0, gpsLng: 0, altitude: 0, originAlt: 0, speed: 0,
      angle: 127, roll: 0, accelGlob: 9.7,
      gpsState: 1, gpsSats: 0, gpsHdop: 0,
      battVolt: 4008, blackbox: 0, config: 65, sysstate: 0,
      maxAltitude: 0, maxSpeed: null, maxAccel: null, message: '',
    })
  })

  it('decodes a packet with a GPS fix and negative altitude', () => {
    const p = decodePayload(hexToBytes(GPS_FIX_HEX))
    expect(p.gpsLat).toBeCloseTo(58.608356, 9)
    expect(p.gpsLng).toBeCloseTo(-4.942988, 9)
    expect(p).toMatchObject({ rx: 255, timeMPU: 1462731, altitude: -2, originAlt: 12, gpsState: 3, gpsSats: 11, gpsHdop: 22, battVolt: 3943 })
  })

  it('reads signed fields as signed', () => {
    const bytes = hexToBytes(STANDBY_HEX)
    bytes[27] = 0xf6 // roll -10
    bytes[28] = 0x9c; bytes[29] = 0xff // accelGlob -100 / 10
    bytes[24] = 0xfb; bytes[25] = 0xff // speed -5
    const p = decodePayload(bytes)
    expect(p.roll).toBe(-10)
    expect(p.accelGlob).toBe(-10)
    expect(p.speed).toBe(-5)
  })

  it('reads the message up to the first NUL and trims it', () => {
    const bytes = new Uint8Array(48)
    bytes.set(new TextEncoder().encode(' hi\0junk'), 40)
    expect(decodePayload(bytes).message).toBe('hi')
  })

  it('reads the rotating peak values', () => {
    const peaks = (tail: string) => {
      const { maxAltitude, maxSpeed, maxAccel, message } = decodePayload(hexToBytes(STANDBY_HEX.slice(0, 80) + tail))
      return { maxAltitude, maxSpeed, maxAccel, message }
    }
    const none = { maxAltitude: null, maxSpeed: null, maxAccel: null, message: '' }
    // As sent in the 19 Jun 2026 flight, where altitude read 4149 and speed 818 at the time.
    expect(peaks('4112A200')).toEqual({ ...none, maxAltitude: 4149 })
    expect(peaks('53F41F00')).toEqual({ ...none, maxSpeed: 818 })
    expect(peaks('47170800')).toEqual({ ...none, maxAccel: 207.1 })
    expect(peaks('41F6FFFF')).toEqual({ ...none, maxAltitude: -1 })
    expect(peaks('6F6B0000')).toEqual({ ...none, message: 'ok' })
    expect(peaks('')).toEqual(none)
  })

  it('names the flight states seen so far, and no others', () => {
    expect([0, 1, 2, 5].map(flightState)).toEqual(['Pad', 'Ascent', 'Descent', 'Unknown (5)'])
  })

  it('rejects payloads shorter than the struct', () => {
    expect(() => decodePayload(new Uint8Array(PAYLOAD_MIN_BYTES - 1))).toThrow(/too short/)
  })

  it('decodes a payload that is a view into a larger buffer', () => {
    const backing = new Uint8Array(100)
    backing.set(hexToBytes(STANDBY_HEX), 7)
    const view = backing.subarray(7, 7 + STANDBY_HEX.length / 2)
    expect(decodePayload(view)).toEqual(decodePayload(hexToBytes(STANDBY_HEX)))
  })
})

describe('PACKET_FIELDS', () => {
  it('fits every field inside the fixed struct without overlaps', () => {
    const size = { u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4 }
    const used = new Set<number>()
    for (const f of PACKET_FIELDS) {
      for (let b = f.offset; b < f.offset + size[f.type]; b++) {
        expect(used.has(b), `${f.key} overlaps byte ${b}`).toBe(false)
        used.add(b)
      }
    }
    expect(Math.max(...used)).toBeLessThan(PAYLOAD_MIN_BYTES)
  })
})

describe('FIELD_DISPLAY', () => {
  it('formats a packet for the detail view', () => {
    const p = decodePayload(hexToBytes(GPS_FIX_HEX))
    const shown = Object.fromEntries(FIELD_DISPLAY.map(f => [f.label, f.render(p)]))
    expect(shown).toMatchObject({
      'Time (MPU)': '1462731 ms',
      Status: 'Pad',
      'GPS Lat': '58.608356°',
      'GPS Lng': '-4.942988°',
      Altitude: '-2 m',
      'Accel (glob)': '9.9 m/s²',
      Battery: '3943 mV (3.943 V)',
      Config: '0x41',
      'Sys State': '0x0000',
      Message: 'Max altitude 0 m',
    })
    expect(FIELD_DISPLAY.at(-1)!.key).toBe('message')
  })
})
