import { hexToBytes } from '../../hex'
import { standard, type Channel } from '../channels'
import type { Driver, Position, Telemetry } from '../driver'
import { LineSplitter } from '../lines'
import { parsePacket, readLine } from './framing'
import { PACKET_KEYS, decodePayload, details, flightState, hasGpsFix, isFlying, pressureAltitude, type Packet } from './packet'

/** Altus Metrum's TeleMetrum, version 2 and newer, through a TeleDongle. It has no command to arm it: it does so itself when started upright. */

function telemetrumPosition(p: Packet): Position | null {
  if (!hasGpsFix(p)) return null // sent as 0,0
  return { lat: p.gpsLat!, lng: p.gpsLng!, source: 'gps', altitude: p.gpsAltitude! }
}

const own = (key: string, channel: Omit<Channel, 'key'>): Channel => ({ key: `telemetrum.${key}`, ...channel, intermittent: true })
/** Every value but the signal strength is only in one type of packet. */
const sometimes = { intermittent: true }

function read(raw: string): Telemetry | null {
  const message = parsePacket(raw)
  const p = message && decodePayload(hexToBytes(message.hex))
  if (!p) return null
  const fix = hasGpsFix(p)
  return {
    values: {
      altitude: p.pressure === null ? null : pressureAltitude(p.pressure),
      agl: p.height,
      verticalSpeed: p.speed,
      accel: p.acceleration,
      battery: p.battery,
      sats: p.gpsSats,
      hdop: fix ? p.gpsHdop : null, // meaningless without one
      rssi: message.rssi,
      'telemetrum.gpsAltitude': fix ? p.gpsAltitude : null,
      'telemetrum.apogee': p.apogeeVoltage,
      'telemetrum.main': p.mainVoltage,
      'telemetrum.temperature': p.temperature,
    },
    position: telemetrumPosition(p),
    stage: p.state === null ? null : flightState(p.state),
    flying: p.state === null ? null : isFlying(p.state),
    gpsState: p.gpsState,
    unitId: String(p.serial),
    fields: { ...p },
    payload: message.hex,
  }
}

/** The ten channels Altus Metrum's own software offers. */
const FREQUENCIES = Array.from({ length: 10 }, (_, n) => 434_550 + n * 100)

export const telemetrum: Driver = {
  id: 'telemetrum',
  name: 'TeleMetrum',
  channels: [
    standard('altitude', sometimes),
    standard('agl', sometimes),
    standard('verticalSpeed', sometimes),
    standard('accel', sometimes),
    standard('battery', sometimes),
    standard('sats', sometimes),
    standard('hdop', sometimes),
    standard('rssi'),
    own('gpsAltitude', { label: 'GPS altitude', unit: 'm', digits: 0, color: '#4ade80' }),
    // High with an igniter connected, near 0 once it has fired.
    own('apogee', { label: 'Apogee igniter', unit: 'V', digits: 2, color: '#f87171' }),
    own('main', { label: 'Main igniter', unit: 'V', digits: 2, color: '#fb923c' }),
    own('temperature', { label: 'Temperature', unit: '°C', digits: 1, color: '#22d3ee' }),
  ],
  // Each type is sent at least about once a second, and sensors ten times a second in ascent.
  link: { lateMs: 5_000, lostMs: 15_000 },
  settings: [
    {
      key: 'frequency', label: 'Frequency', default: '434550',
      choices: FREQUENCIES.map(kHz => ({ value: String(kHz), label: `${(kHz / 1000).toFixed(3)} MHz` })),
    },
    {
      key: 'rate', label: 'Telemetry rate', default: '0',
      choices: [{ value: '0', label: '38400 baud' }, { value: '1', label: '9600 baud' }, { value: '2', label: '2400 baud' }],
    },
  ],
  // Ends anything half typed, turns echo off, then sets the radio with receiving stopped, as Altus Metrum's
  // software does. `m 20` receives 32-byte packets (0x20). Nothing is saved to the TeleDongle.
  startCommand: ({ frequency, rate }) => `\nE 0\nm 0\nc F ${frequency}\nc T ${rate}\nm 20\n`,
  createSplitter: () => new LineSplitter(readLine),
  read,
  details: ({ fields }) => details(fields as unknown as Packet),
  csvFields: PACKET_KEYS,
}
