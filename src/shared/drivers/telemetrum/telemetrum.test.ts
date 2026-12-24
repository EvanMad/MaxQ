import { describe, expect, it } from 'vitest'
import { telemetrum } from '.'
import { driverSettings } from '..'
import { parsePacket } from './framing'
import { flightState, isFlying, pressureAltitude } from './packet'

/** As a TeleDongle gave them on a flight on 14 Apr 2024, seconds after launch unless noted. */
const SENSORS = 'TELEM 223d2c238b0a03c6ff4c810100d6082d01ed07d600680c0d0406047b27882476000285c1'
const CALIBRATION = 'TELEM 223d2c478b0b03e9fffb8a0100e5ffe6ff0d00fe00620c030403047b27882476000286ad'
const LOCATION = 'TELEM 223d2cef8a05fff300abbb641f499e17ff18040e0c140e0a050901960bb1287a0006860a'
/** Before launch. */
const NO_FIX = 'TELEM 223d2c530c0560efff000000000000000018040e0b343be7e7e7010000000000ffdc8832'
const SATELLITES = 'TELEM 223d2c658b060c051f072508240a1d1027122217201a281b291f257b1e88207a000a8d26'
const CONFIG = 'TELEM 223d2c4c8c040b0f00011a01002c01c0034c55524131000000312e392e313700000884e4'
/** Damaged on the way: its status says the radio's CRC failed, though its checksum is right. */
const DAMAGED = 'TELEM 223d2c3c8f05fffd03eb7fed7c7a0914e1c3ddfd59e8903bddf5c6f46fced6160efa084b'

const read = (line: string) => telemetrum.read(line)!

/** A line with some of its packet's bytes replaced, and its checksum put right. */
function edited(line: string, changes: Record<number, number>): string {
  const bytes = line.slice(6).match(/../g)!.map(h => parseInt(h, 16))
  for (const [offset, value] of Object.entries(changes)) bytes[Number(offset) + 1] = value
  bytes[bytes.length - 1] = bytes.slice(1, -1).reduce((a, b) => a + b, 0x5a) & 0xff
  return `TELEM ${bytes.map(b => b.toString(16).padStart(2, '0')).join('')}`
}

describe('packets', () => {
  it('reads sensors', () => {
    const { values, stage, position, gpsState, unitId } = read(SENSORS)
    expect({ stage, position, gpsState, unitId }).toEqual({ stage: 'Boost', position: null, gpsState: null, unitId: '11325' })
    expect(values).toMatchObject({ agl: 214, verticalSpeed: 126.8125, accel: 18.8125, rssi: -73, 'telemetrum.temperature': 22.62 })
    expect(values.altitude).toBeCloseTo(226, 0)
    expect(values.battery).toBeCloseTo(3.99, 2)
    expect(values['telemetrum.apogee']).toBeCloseTo(3.93, 2)
    expect(values['telemetrum.main']).toBeCloseTo(3.9, 2)
    expect(values.sats).toBeNull()
  })

  it('reads a location', () => {
    const { values, stage, position, gpsState, fields } = read(LOCATION)
    expect(stage).toBeNull()
    expect(gpsState).toBe('Fix')
    expect(position).toMatchObject({ source: 'gps', altitude: 243 })
    expect(position!.lat).toBeCloseTo(52.6695339, 7)
    expect(position!.lng).toBeCloseTo(-1.5229367, 7)
    expect(values).toMatchObject({ sats: 15, hdop: 0.5, altitude: null, 'telemetrum.gpsAltitude': 243 })
    expect(fields).toMatchObject({ gpsTime: '2024-04-14T12:20:14Z', gpsGroundSpeed: 29.66, gpsClimbRate: 104.17, gpsCourse: 244 })
  })

  it('has no position, altitude or HDOP without a fix', () => {
    const { values, position, gpsState } = read(NO_FIX)
    expect({ position, gpsState }).toEqual({ position: null, gpsState: 'No fix' })
    expect(values).toMatchObject({ sats: 0, hdop: null, 'telemetrum.gpsAltitude': null })
    expect(read(edited(NO_FIX, { 5: 0 })).gpsState).toBe('Not running')
  })

  it('counts satellites from four bits, so 8 is not 0', () => {
    expect(read(edited(LOCATION, { 5: 0xf8 }))).toMatchObject({ gpsState: 'Fix', values: { sats: 8 } })
  })

  it('reads GPS altitudes too high for two bytes, only when the packet says it has three', () => {
    const altitude = (mode: number) => read(edited(LOCATION, { 6: 0x40, 7: 0x9c, 25: mode, 31: 0 })).position!.altitude
    expect(altitude(1)).toBe(40_000)
    expect(altitude(0)).toBe(40_000 - 65_536)
  })

  it('reads the others', () => {
    expect(read(CONFIG).fields).toMatchObject({ callsign: 'LURA1', version: '1.9.17', flight: 15, mainDeploy: 300, apogeeDelay: 1 })
    expect(read(CALIBRATION).fields).toMatchObject({ groundPressure: 101_115 })
    expect(read(SATELLITES).fields).toMatchObject({ satsTracked: 12, signals: '5:31 7:37 8:36 10:29 16:39 18:34 23:32 26:40 27:41 31:37 123:30 136:32' })
    expect(read(CONFIG).stage).toBeNull()
  })

  it('lists only the fields a packet has', () => {
    const labels = (line: string) => telemetrum.details(read(line)).map(([label]) => label)
    expect(labels(CONFIG)).toContain('Callsign')
    expect(labels(CONFIG)).not.toContain('Battery')
    expect(labels(SENSORS)).toContain('Battery')
  })

  it('marks every value that some packets leave out as intermittent, so panels keep the last one', () => {
    const packets = [SENSORS, CALIBRATION, LOCATION, SATELLITES, CONFIG].map(read)
    for (const c of telemetrum.channels) {
      expect(packets.some(p => p.values[c.key] != null), c.key).toBe(true)
      expect(c.intermittent ?? false, c.key).toBe(packets.some(p => p.values[c.key] == null))
    }
  })

  it("does not read other Altus Metrum boards' sensors as a TeleMetrum's", () => {
    for (const type of [0x01, 0x08, 0x11]) expect(telemetrum.read(edited(SENSORS, { 4: type }))).toBeNull()
  })

  it('names the flight states, and no others', () => {
    expect([2, 3, 6, 8, 42].map(flightState)).toEqual(['Pad', 'Boost', 'Drogue', 'Landed', 'Unknown (42)'])
  })

  it('is flying from boost until landed, and only sensors say', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(isFlying)).toEqual([false, false, false, true, true, true, true, true, false])
    expect([9, 10, 42].map(isFlying)).toEqual([null, null, null])
    expect([SENSORS, LOCATION].map(l => read(l).flying)).toEqual([true, null])
  })
})

describe('pressureAltitude', () => {
  it('agrees with the standard atmosphere, above the tropopause too', () => {
    expect(pressureAltitude(101_325)).toBeCloseTo(0, 5)
    expect(pressureAltitude(54_020)! / 5000).toBeCloseTo(1, 3)
    expect(pressureAltitude(12_045)! / 15_000).toBeCloseTo(1, 2)
    expect(pressureAltitude(0)).toBeNull()
  })
})

describe('the stream', () => {
  const kinds = (text: string) => telemetrum.createSplitter().push(text).map(e => e.kind)

  it('refuses packets damaged by radio or USB, but keeps them', () => {
    const garbled = SENSORS.replace('8a', '8b').replace('0a03', '0a04')
    expect(parsePacket(DAMAGED)).toBeNull()
    expect(parsePacket(garbled)).toBeNull()
    expect(kinds(`${DAMAGED}\n${garbled}\n${SENSORS}\n`)).toEqual(['unread', 'unread', 'packet'])
  })

  it('finds a packet after a prompt, and takes one with no line end only when whole', () => {
    expect(kinds(`> ${SENSORS}\r\nSyntax error\n`)).toEqual(['packet', 'status'])
    const splitter = telemetrum.createSplitter()
    splitter.push(SENSORS.slice(0, 60))
    expect(splitter.flush()).toEqual([])
    splitter.push(SENSORS.slice(60))
    expect(splitter.flush()).toEqual([{ kind: 'packet', raw: SENSORS }])
  })
})

describe('the start command', () => {
  it('sets the frequency and rate, then receives', () => {
    expect(telemetrum.startCommand(driverSettings(telemetrum, { frequency: '434650', rate: 'x' }))).toBe('\nE 0\nm 0\nc F 434650\nc T 0\nm 20\n')
  })
})
