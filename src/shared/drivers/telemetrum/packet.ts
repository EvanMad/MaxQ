import { field, fixed, plain, readField, unit, type FieldSpec } from '../fields'

/**
 * TeleMetrum telemetry packets, for version 2 boards and newer. Each is 32
 * bytes and one of several types, so a value is only in some of them.
 *
 * From Altus Metrum's "AltOS Telemetry" (v1.9.22) and the AltOS source, checked
 * against a recording of a 2024 flight:
 * https://altusmetrum.org/AltOS/doc/telemetry.html
 *
 * The document is wrong in three places, where this follows the source:
 * - Pressure is in Pa, not Pa × 10: the recording has 101 074 on the ground.
 * - DOPs are × 10, not × 5.
 * - The last byte of a location isn't unused: see `ALTITUDE_24`.
 */

export const PACKET_BYTES = 32

const FLIGHT_STATES = ['Startup', 'Idle', 'Pad', 'Boost', 'Fast', 'Coast', 'Drogue', 'Main', 'Landed', 'Invalid', 'Stateless']

export function flightState(state: number): string {
  return FLIGHT_STATES[state] ?? `Unknown (${state})`
}

/** Boost to Main. Invalid and Stateless don't say. */
export function isFlying(state: number): boolean | null {
  return state <= 8 ? state >= 3 && state <= 7 : null
}

/** A 12-bit reading of a 3.3 V range, behind a divider. */
const volts = (divider: number) => (raw: number) => (raw / 4095) * 3.3 * divider
const batteryVolts = volts((5.6 + 10) / 10)
const pyroVolts = volts((100 + 27) / 27)

const GPS_SCALE = 1e-7
const degrees = fixed(7, '°')

const HEADER = [
  field({ key: 'serial', label: 'Serial', offset: 0, type: 'u16', format: plain }),
  // Starts again every 11 minutes.
  field({ key: 'tick',   label: 'Time',   offset: 2, type: 'u16', convert: v => v / 100, format: fixed(2, ' s') }),
] as const

const SENSOR = [
  field({ key: 'state',         label: 'State',               offset: 5,  type: 'u8',  format: flightState }),
  field({ key: 'accelRaw',      label: 'Accelerometer (raw)', offset: 6,  type: 'i16', format: plain }),
  field({ key: 'pressure',      label: 'Pressure',            offset: 8,  type: 'i32', format: unit(' Pa') }),
  field({ key: 'temperature',   label: 'Temperature',         offset: 12, type: 'i16', convert: v => v / 100, format: fixed(2, ' °C') }),
  field({ key: 'acceleration',  label: 'Acceleration',        offset: 14, type: 'i16', convert: v => v / 16, format: fixed(1, ' m/s²') }),
  field({ key: 'speed',         label: 'Vertical speed',      offset: 16, type: 'i16', convert: v => v / 16, format: fixed(1, ' m/s') }),
  field({ key: 'height',        label: 'Height (AGL)',        offset: 18, type: 'i16', format: unit(' m') }),
  field({ key: 'battery',       label: 'Battery',             offset: 20, type: 'i16', convert: batteryVolts, format: fixed(2, ' V') }),
  field({ key: 'apogeeVoltage', label: 'Apogee igniter',      offset: 22, type: 'i16', convert: pyroVolts, format: fixed(2, ' V') }),
  field({ key: 'mainVoltage',   label: 'Main igniter',        offset: 24, type: 'i16', convert: pyroVolts, format: fixed(2, ' V') }),
] as const

const CALIBRATION = [
  field({ key: 'groundPressure', label: 'Ground pressure',      offset: 8,  type: 'i32', format: unit(' Pa') }),
  field({ key: 'groundAccel',    label: 'Ground accelerometer', offset: 12, type: 'i16', format: plain }),
  field({ key: 'accelPlusG',     label: 'Accelerometer +1 g',   offset: 14, type: 'i16', format: plain }),
  field({ key: 'accelMinusG',    label: 'Accelerometer −1 g',   offset: 16, type: 'i16', format: plain }),
] as const

const CONFIG = [
  field({ key: 'deviceType',   label: 'Device type',  offset: 5,  type: 'u8',  format: plain }),
  field({ key: 'flight',       label: 'Flight',       offset: 6,  type: 'u16', format: plain }),
  field({ key: 'configMajor',  label: 'Config major', offset: 8,  type: 'u8',  format: plain }),
  field({ key: 'configMinor',  label: 'Config minor', offset: 9,  type: 'u8',  format: plain }),
  field({ key: 'apogeeDelay',  label: 'Apogee delay', offset: 10, type: 'u16', format: unit(' s') }),
  field({ key: 'mainDeploy',   label: 'Main deploy',  offset: 12, type: 'u16', format: unit(' m') }),
  field({ key: 'flightLogMax', label: 'Max log size', offset: 14, type: 'u16', format: unit(' kB') }),
] as const

const LOCATION = [
  field({ key: 'gpsFlags',       label: 'GPS flags',        offset: 5,  type: 'u8',  format: v => `0x${v.toString(16).padStart(2, '0')}` }),
  field({ key: 'gpsSats',        label: 'GPS satellites',   offset: 5,  type: 'u8',  convert: v => v & 0x0f, format: plain }),
  field({ key: 'gpsAltitude',    label: 'GPS altitude',     offset: 6,  type: 'i16', format: unit(' m') }),
  field({ key: 'gpsLat',         label: 'GPS Lat',          offset: 8,  type: 'i32', convert: v => v * GPS_SCALE, format: degrees }),
  field({ key: 'gpsLng',         label: 'GPS Lng',          offset: 12, type: 'i32', convert: v => v * GPS_SCALE, format: degrees }),
  field({ key: 'gpsPdop',        label: 'GPS PDOP',         offset: 22, type: 'u8',  convert: v => v / 10, format: fixed(1) }),
  field({ key: 'gpsHdop',        label: 'GPS HDOP',         offset: 23, type: 'u8',  convert: v => v / 10, format: fixed(1) }),
  field({ key: 'gpsVdop',        label: 'GPS VDOP',         offset: 24, type: 'u8',  convert: v => v / 10, format: fixed(1) }),
  field({ key: 'gpsMode',        label: 'GPS mode',         offset: 25, type: 'u8',  format: plain }),
  field({ key: 'gpsGroundSpeed', label: 'GPS ground speed', offset: 26, type: 'u16', convert: v => v / 100, format: fixed(2, ' m/s') }),
  field({ key: 'gpsClimbRate',   label: 'GPS climb rate',   offset: 28, type: 'i16', convert: v => v / 100, format: fixed(2, ' m/s') }),
  field({ key: 'gpsCourse',      label: 'GPS course',       offset: 30, type: 'u8',  convert: v => v * 2, format: unit('°') }),
] as const

const SATELLITES = [
  field({ key: 'satsTracked', label: 'Satellites tracked', offset: 5, type: 'u8', format: plain }),
] as const

/** Those a TeleMetrum sends, by the type byte. It can also pass on a companion board's data (7), which isn't read. */
const TYPES = {
  0x04: { name: 'Configuration', fields: CONFIG },
  0x05: { name: 'GPS location', fields: LOCATION },
  0x06: { name: 'GPS satellites', fields: SATELLITES },
  0x0a: { name: 'Sensors', fields: SENSOR },
  0x0b: { name: 'Calibration', fields: CALIBRATION },
} as const satisfies Record<number, { name: string; fields: readonly FieldSpec[] }>

type PacketType = keyof typeof TYPES
const TYPE_OFFSET = 4

const NUMBERS = [...HEADER, ...Object.values(TYPES).flatMap((t): readonly (typeof t.fields)[number][] => t.fields)]
type NumberKey = (typeof NUMBERS)[number]['key']

/** What isn't a number, with the packet it is in. */
const TEXTS = [
  { key: 'callsign', label: 'Callsign',      type: 0x04 },
  { key: 'version',  label: 'Firmware',      type: 0x04 },
  { key: 'gpsState', label: 'GPS state',     type: 0x05 },
  { key: 'gpsTime',  label: 'GPS time',      type: 0x05 },
  { key: 'signals',  label: 'Signals (C/N0)', type: 0x06 },
] as const
type TextKey = (typeof TEXTS)[number]['key']

/** Every field of every type, null for those of the other types. */
export type Packet = { type: PacketType } & Record<Exclude<NumberKey, 'serial' | 'tick'>, number | null> &
  Record<'serial' | 'tick', number> &
  Record<TextKey, string | null>

export const PACKET_KEYS: readonly (keyof Packet)[] = ['type', ...NUMBERS.map(f => f.key), ...TEXTS.map(t => t.key)]

const GPS_VALID = 0x10
const GPS_RUNNING = 0x20
const GPS_DATE_VALID = 0x40
/** In `gpsMode`: the altitude has a third byte, at the end of the packet. */
const ALTITUDE_24 = 0x01
const ALTITUDE_HIGH_OFFSET = 31

export const hasGpsFix = (p: Packet) => p.gpsFlags !== null && (p.gpsFlags & GPS_VALID) !== 0

function readLocation(view: DataView, p: Packet): void {
  const flags = p.gpsFlags!
  p.gpsState = flags & GPS_VALID ? 'Fix' : flags & GPS_RUNNING ? 'No fix' : 'Not running'
  if (p.gpsMode! & ALTITUDE_24) p.gpsAltitude = view.getUint16(6, true) | (view.getInt8(ALTITUDE_HIGH_OFFSET) << 16)
  if (flags & GPS_DATE_VALID) {
    const [year, month, day, hour, minute, second] = Array.from({ length: 6 }, (_, i) => String(view.getUint8(16 + i)).padStart(2, '0'))
    p.gpsTime = `20${year}-${month}-${day}T${hour}:${minute}:${second}Z`
  }
}

function readText(payload: Uint8Array, offset: number): string {
  const chars = payload.subarray(offset, offset + 8)
  const end = chars.indexOf(0)
  return String.fromCharCode(...(end === -1 ? chars : chars.subarray(0, end)))
}

const MAX_SATELLITES = 12

function readSignals(view: DataView, count: number): string {
  return Array.from({ length: Math.min(count, MAX_SATELLITES) }, (_, i) => `${view.getUint8(6 + i * 2)}:${view.getUint8(7 + i * 2)}`).join(' ')
}

/** Null for a type a TeleMetrum v2 doesn't send. */
export function decodePayload(payload: Uint8Array): Packet | null {
  if (payload.length < PACKET_BYTES) throw new Error(`payload too short: ${payload.length} bytes`)
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
  const type = view.getUint8(TYPE_OFFSET)
  if (!Object.hasOwn(TYPES, type)) return null

  const p = Object.fromEntries(PACKET_KEYS.map(key => [key, null])) as unknown as Packet
  p.type = type as PacketType
  for (const f of [...HEADER, ...TYPES[p.type].fields]) p[f.key] = readField(f, view)
  if (type === 0x04) {
    p.callsign = readText(payload, 16)
    p.version = readText(payload, 24)
  }
  if (type === 0x05) readLocation(view, p)
  if (type === 0x06) p.signals = readSignals(view, p.satsTracked!)
  return p
}

/** The fields this packet has. */
export function details(p: Packet): [label: string, value: string][] {
  const { name, fields } = TYPES[p.type]
  return [
    ['Packet', name],
    ...[...HEADER, ...fields].map((f): [string, string] => [f.label, f.format(p[f.key]!)]),
    ...TEXTS.filter(t => t.type === p.type).map((t): [string, string] => [t.label, p[t.key] || '—']),
  ]
}

const SEA_LEVEL_PA = 101_325
const TROPOPAUSE_PA = 22_632
const TROPOPAUSE_M = 11_000

/**
 * Altitude above sea level in the standard atmosphere, as Altus Metrum's own
 * software works it out. The weather shifts it, equally for the whole flight:
 * in the recording it is 13 m on the ground, where GPS has 107 m.
 */
export function pressureAltitude(pa: number): number | null {
  if (pa <= 0) return null
  return pa > TROPOPAUSE_PA
    ? 44_330.8 * (1 - (pa / SEA_LEVEL_PA) ** 0.190263)
    : TROPOPAUSE_M + 6341.6 * Math.log(TROPOPAUSE_PA / pa)
}
