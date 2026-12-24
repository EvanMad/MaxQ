import { standard } from '../channels'
import type { Driver, Position, Telemetry } from '../driver'
import { hexToBytes } from '../../hex'
import { PacketSplitter, parsePacket } from './framing'
import { FIELD_DISPLAY, PACKET_FIELDS, PEAK_KEYS, decodePayload, flightState, isFlying, type Packet } from './packet'

/** `gpsState` values from here up are a fix. Only 1 (none) and 3 have been seen. */
const MIN_FIX_STATE = 2

/**
 * Without a fix the Reperix keeps sending positions, which it can only be
 * estimating: on the 19 Jun 2026 flight, `gpsState` was 1 with 0 satellites for
 * 6 km of ascent while the position kept moving. It was 3 for every real fix.
 * 0,0 means it has no position at all.
 */
export function reperixPosition(p: Packet): Position | null {
  if (p.gpsLat === 0 && p.gpsLng === 0) return null
  const fix = p.gpsState >= MIN_FIX_STATE && p.gpsSats > 0
  return { lat: p.gpsLat, lng: p.gpsLng, source: fix ? 'gps' : 'estimated' }
}

function read(raw: string): Telemetry | null {
  const message = parsePacket(raw)
  if (!message) return null
  const { hex, rssi, snr } = message
  const p = decodePayload(hexToBytes(hex))
  return {
    values: {
      altitude: p.altitude,
      agl: p.altitude - p.originAlt,
      speed: p.speed, // stayed positive all the way down on the 19 Jun 2026 flight
      accel: p.accelGlob,
      angle: p.angle,
      roll: p.roll,
      battery: p.battVolt / 1000,
      sats: p.gpsSats,
      hdop: p.gpsHdop,
      maxAltitude: p.maxAltitude,
      maxSpeed: p.maxSpeed,
      maxAccel: p.maxAccel,
      rssi,
      snr,
    },
    position: reperixPosition(p),
    stage: flightState(p.status),
    flying: isFlying(p.status),
    gpsState: String(p.gpsState),
    unitId: String(p.uid),
    fields: p,
    payload: hex,
  }
}

export const reperix: Driver = {
  id: 'reperix',
  name: 'Reperix',
  channels: [
    standard('altitude'),
    standard('agl'),
    standard('speed'),
    standard('accel'),
    standard('angle'),
    standard('roll'),
    standard('battery'),
    standard('sats'),
    standard('hdop'),
    standard('rssi'),
    standard('snr'),
    standard('maxAltitude', { intermittent: true }),
    standard('maxSpeed', { intermittent: true }),
    standard('maxAccel', { intermittent: true }),
  ],
  // Packets normally arrive about every 0.6 s.
  link: { lateMs: 5_000, lostMs: 15_000 },
  settings: [],
  startCommand: () => 'start101Reperix\n',
  createSplitter: () => new PacketSplitter(),
  read,
  details: ({ fields }) => FIELD_DISPLAY.map(f => [f.label, f.render(fields as Packet)]),
  csvFields: [...PACKET_FIELDS.map(f => f.key), ...PEAK_KEYS, 'message'],
}
