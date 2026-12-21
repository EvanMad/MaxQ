/**
 * Reperix telemetry packet layout: the single source of truth for decoding
 * and displaying a payload. Shared by the main process and the renderer.
 *
 * To add a field, add one entry to PACKET_FIELDS: the decoder, the Packet type
 * and the Debug page's field list all follow from it.
 * Keep it in step with decode_payload() in parser.py, which the Python export
 * scripts use.
 */

export const PAYLOAD_MIN_BYTES = 40
const MESSAGE_OFFSET = 40

const GPS_INT32_SCALE = 1e-6
const ACCEL_SCALE = 10.0

type WireType = 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'i32'

const READERS: Record<WireType, (view: DataView, offset: number) => number> = {
  u8:  (v, o) => v.getUint8(o),
  i8:  (v, o) => v.getInt8(o),
  u16: (v, o) => v.getUint16(o, true),
  i16: (v, o) => v.getInt16(o, true),
  u32: (v, o) => v.getUint32(o, true),
  i32: (v, o) => v.getInt32(o, true),
}

interface FieldSpec<K extends string = string> {
  key: K
  label: string
  /** Byte offset in the payload; every multi-byte field is little-endian. */
  offset: number
  type: WireType
  /** Raw wire value to engineering units. Omit to keep the raw value. */
  convert?: (raw: number) => number
  format: (value: number) => string
}

/** Narrows each entry's key to a literal so the Packet type can be derived. */
const field = <K extends string>(spec: FieldSpec<K>): FieldSpec<K> => spec

const plain = (v: number) => String(v)
const hex = (digits: number) => (v: number) => `0x${v.toString(16).padStart(digits, '0')}`

/**
 * Flight states, by the `status` field. No published spec: these are read off
 * the 19 Jun 2026 flight (0 on the pad, 1 from launch, 2 from around apogee to
 * the last frame). Other values haven't been seen, so they are shown as numbers.
 */
const FLIGHT_STATES: Readonly<Record<number, string>> = { 0: 'Pad', 1: 'Ascent', 2: 'Descent' }

export function flightState(status: number): string {
  return FLIGHT_STATES[status] ?? `Unknown (${status})`
}

const unit = (suffix: string) => (v: number) => `${v}${suffix}`

export const PACKET_FIELDS = [
  field({ key: 'uid',       label: 'Unit ID',      offset: 0,  type: 'u16', format: plain }),
  field({ key: 'fw',        label: 'Firmware',     offset: 2,  type: 'u16', format: plain }),
  field({ key: 'rx',        label: 'RX',           offset: 4,  type: 'u8',  format: plain }),
  field({ key: 'timeMPU',   label: 'Time (MPU)',   offset: 5,  type: 'u32', format: unit(' ms') }),
  field({ key: 'status',    label: 'Status',       offset: 9,  type: 'u8',  format: flightState }),
  field({ key: 'gpsLat',    label: 'GPS Lat',      offset: 10, type: 'i32', convert: v => v * GPS_INT32_SCALE, format: v => `${v.toFixed(6)}°` }),
  field({ key: 'gpsLng',    label: 'GPS Lng',      offset: 14, type: 'i32', convert: v => v * GPS_INT32_SCALE, format: v => `${v.toFixed(6)}°` }),
  field({ key: 'altitude',  label: 'Altitude',     offset: 18, type: 'i32', format: unit(' m') }),
  field({ key: 'originAlt', label: 'Origin Alt',   offset: 22, type: 'i16', format: unit(' m') }),
  field({ key: 'speed',     label: 'Speed',        offset: 24, type: 'i16', format: unit(' m/s') }),
  // Whole degrees, 0-180. About 90 with the rocket upright: 82 on the launch rail, 76-99 in ascent.
  field({ key: 'angle',     label: 'Angle',        offset: 26, type: 'u8',  format: unit('°') }),
  field({ key: 'roll',      label: 'Roll',         offset: 27, type: 'i8',  format: unit('°') }),
  field({ key: 'accelGlob', label: 'Accel (glob)', offset: 28, type: 'i16', convert: v => v / ACCEL_SCALE, format: v => `${v.toFixed(1)} m/s²` }),
  field({ key: 'gpsState',  label: 'GPS State',    offset: 30, type: 'u8',  format: plain }),
  field({ key: 'gpsSats',   label: 'GPS Sats',     offset: 31, type: 'u8',  format: plain }),
  field({ key: 'gpsHdop',   label: 'GPS HDOP',     offset: 32, type: 'u8',  format: plain }),
  field({ key: 'battVolt',  label: 'Battery',      offset: 33, type: 'u16', format: v => `${v} mV (${(v / 1000).toFixed(3)} V)` }),
  field({ key: 'blackbox',  label: 'Blackbox',     offset: 35, type: 'u16', format: plain }),
  field({ key: 'config',    label: 'Config',       offset: 37, type: 'u8',  format: hex(2) }),
  field({ key: 'sysstate',  label: 'Sys State',    offset: 38, type: 'u16', format: hex(4) }),
] as const

export type NumericField = (typeof PACKET_FIELDS)[number]['key']

/**
 * The tracker's own record of the flight's maximums. Each packet carries one,
 * in turn, in the 4 bytes after the struct: a letter, then the value × 10 as a
 * little-endian i24. They cover moments whose packets were lost.
 */
export const PEAKS = {
  maxAltitude: { id: 'A', label: 'Max altitude',     unit: 'm' },
  maxSpeed:    { id: 'S', label: 'Max speed',        unit: 'm/s' },
  maxAccel:    { id: 'G', label: 'Max acceleration', unit: 'm/s²' },
} as const
export type PeakKey = keyof typeof PEAKS
export const PEAK_KEYS = Object.keys(PEAKS) as PeakKey[]
const PEAK_BYTES = 4
const PEAK_SCALE = 10

/** Each peak is null in packets that carry another one. `message` is any other text, empty when there is a peak. */
export type Packet = Record<NumericField, number> & Record<PeakKey, number | null> & { message: string }

function renderMessage(p: Packet): string {
  const key = PEAK_KEYS.find(k => p[k] !== null)
  return key ? `${PEAKS[key].label} ${p[key]} ${PEAKS[key].unit}` : p.message || '—'
}

/** Field list for detail views: every numeric field, then the peak or message. */
export const FIELD_DISPLAY: readonly { key: keyof Packet; label: string; render: (p: Packet) => string }[] = [
  ...PACKET_FIELDS.map(f => ({ key: f.key, label: f.label, render: (p: Packet) => f.format(p[f.key]) })),
  { key: 'message', label: 'Message', render: renderMessage },
]

const asciiDecoder = new TextDecoder('ascii')

export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length >> 1)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

export function decodePayload(payload: Uint8Array): Packet {
  if (payload.length < PAYLOAD_MIN_BYTES) {
    throw new Error(`payload too short: ${payload.length} bytes`)
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)

  const packet = {} as Packet
  for (const f of PACKET_FIELDS) {
    const raw = READERS[f.type](view, f.offset)
    packet[f.key] = f.convert ? f.convert(raw) : raw
  }

  packet.maxAltitude = packet.maxSpeed = packet.maxAccel = null
  packet.message = ''
  const tail = payload.subarray(MESSAGE_OFFSET)
  const peak = tail.length === PEAK_BYTES ? PEAK_KEYS.find(k => PEAKS[k].id.charCodeAt(0) === tail[0]) : undefined
  if (peak) {
    // The top three bytes of an i32 are the i24, sign included.
    packet[peak] = (view.getInt32(MESSAGE_OFFSET, true) >> 8) / PEAK_SCALE
    return packet
  }
  const nul = tail.indexOf(0)
  packet.message = asciiDecoder.decode(nul === -1 ? tail : tail.subarray(0, nul)).trim()
  return packet
}
