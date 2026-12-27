import { standard, type Channel } from '../channels'
import type { Driver, Position, Telemetry } from '../driver'
import { hexToBytes } from '../../hex'
import { LineSplitter, parsePacket } from './framing'
import { PYRO_STATES, decodePayload, details, flightStage, isFlying, type Packet } from './packet'

/**
 * Silicdyne's Fluctus, through its Steady ground station.
 */

/**
 * `gpsState` is documented only as 0-5. Those are the values of a u-blox
 * receiver's fix type (0 none, 1 dead reckoning, 2 2D, 3 3D, 4 GPS and dead
 * reckoning, 5 time only), and the Reperix's agree with it: 1 with positions it
 * was estimating, 3 with real ones. Not yet confirmed on a Fluctus.
 */
const FIX_STATES = [2, 3, 4]

export function fluctusPosition(p: Pick<Packet, 'gpsLat' | 'gpsLng' | 'gpsState'>): Position | null {
  if (p.gpsLat === 0 && p.gpsLng === 0) return null
  return { lat: p.gpsLat, lng: p.gpsLng, source: FIX_STATES.includes(p.gpsState) ? 'gps' : 'estimated' }
}

const own = (key: string, channel: Omit<Channel, 'key'>): Channel => ({ key: `fluctus.${key}`, ...channel })
const pyro = (letter: string) => own(`pyro${letter}`, { label: `Pyro ${letter}`, unit: '', digits: 0, color: '#f87171', states: PYRO_STATES, group: 'pyro' })
const input = (n: number) => own(`input${n}`, { label: `User input ${n}`, unit: 'V', digits: 2, color: '#22d3ee' })
const volts = (mV: number | null) => (mV === null ? null : mV / 1000)

function read(raw: string): Telemetry | null {
  const message = parsePacket(raw)
  if (!message) return null
  const { hex, rssi, snr } = message
  const p = decodePayload(hexToBytes(hex))
  return {
    values: {
      altitude: p.altitude,
      verticalSpeed: p.speedVert,
      accel: p.accel,
      battery: volts(p.battVoltage),
      maxAltitude: p.maxAltitude,
      maxVerticalSpeed: p.maxSpeedVert,
      maxAccel: p.maxAccel,
      rssi,
      snr,
      'fluctus.angle': p.angle,
      'fluctus.flightTime': p.flightTime,
      'fluctus.pyroA': p.pyroA,
      'fluctus.pyroB': p.pyroB,
      'fluctus.pyroC': p.pyroC,
      'fluctus.logFree': p.logFree,
      'fluctus.input1': volts(p.userIn1),
      'fluctus.input2': volts(p.userIn2),
    },
    position: fluctusPosition(p),
    stage: flightStage(p.status),
    flying: isFlying(p.status),
    gpsState: String(p.gpsState),
    unitId: String(p.uid),
    fields: { ...p },
    payload: hex,
  }
}

export const fluctus: Driver = {
  id: 'fluctus',
  name: 'Fluctus',
  channels: [
    standard('altitude'),
    standard('verticalSpeed'),
    standard('accel'),
    standard('battery'),
    standard('rssi'),
    standard('snr'),
    standard('maxAltitude', { intermittent: true }),
    standard('maxVerticalSpeed', { intermittent: true }),
    standard('maxAccel', { intermittent: true }),
    // Not the standard angle: what it is measured from isn't documented.
    own('angle', { label: 'Angle', unit: '°', digits: 0, color: '#a78bfa' }),
    own('flightTime', { label: 'Flight time', unit: 's', digits: 1, color: '#94a3b8' }),
    pyro('A'),
    pyro('B'),
    pyro('C'),
    own('logFree', { label: 'Log space free', unit: '%', digits: 0, color: '#94a3b8' }),
    input(1),
    input(2),
  ],
  // How often it sends isn't documented; these are the Reperix's.
  link: { lateMs: 5_000, lostMs: 15_000 },
  settings: [
    {
      key: 'band', label: 'Band', default: '1', // the band and channel steady-rs uses
      choices: [{ value: '0', label: 'US, 902–928 MHz' }, { value: '1', label: 'EU, 863–870 MHz' }],
    },
    {
      key: 'channel', label: 'Channel', default: '00',
      choices: Array.from({ length: 26 }, (_, n) => ({ value: String(n).padStart(2, '0'), label: String(n) })),
    },
  ],
  startCommand: ({ band, channel }) => `start${band}${channel}Fluctus\n`,
  // From section 2.2 of the protocol document, and steady-rs: there is no reply, but the
  // status in the next packet goes from Idle to Armed. The manual (1.7b, section 3.6) says
  // its rules, which fire the pyros, run from then on. Neither gives a command to disarm it.
  arm: {
    command: 'startf\n',
    from: 'Idle',
    warning: 'Its outputs can fire as soon as it is armed, and it can’t be disarmed from here.',
  },
  createSplitter: () => new LineSplitter(),
  read,
  details: ({ fields }) => details(fields as unknown as Packet),
  csvFields: [
    'uid', 'fw', 'rx', 'timeMPU', 'status', 'altitude', 'speedVert', 'accel', 'angle', 'battVoltage', 'flightTime',
    'pyroA', 'pyroB', 'pyroC', 'logFree', 'gpsLat', 'gpsLng', 'gpsState', 'warnCode',
    'maxAltitude', 'maxSpeedVert', 'maxAccel', 'userIn1', 'userIn2',
  ] satisfies (keyof Packet)[],
}
