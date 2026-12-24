/**
 * Fluctus telemetry packet layout (binary "B" packets, firmware 1.7b).
 *
 * From Silicdyne's "Steady ground station USB interface protocol", May 2025:
 * https://silicdyne.net//resources/docs/fluctus_sgs_interface_protocol_1_7b.pdf
 * and steady-rs, which has read real flights with the same layout:
 * https://github.com/leedsrocketry/steady-rs
 *
 * The document says its worked example is 40 bytes. It is 38, which is also what
 * its field list adds up to.
 */

export const PAYLOAD_MIN_BYTES = 38
/** With the two user inputs, sent only when set up in Silicdyne's own software. */
const PAYLOAD_WITH_INPUTS = 42

const STAGES = ['Idle', 'Armed', 'Countdown', 'Waiting for launch', 'Ascent', 'Descent', 'Touchdown']

export function flightStage(status: number): string {
  return STAGES[status] ?? `Unknown (${status})`
}

/** In ascent or descent. */
export function isFlying(status: number): boolean | null {
  return status in STAGES ? status === 4 || status === 5 : null
}

/** Two bits for each output. 2 isn't documented. */
export const PYRO_STATES: Readonly<Record<number, string>> = { 0: 'No continuity', 1: 'Continuity', 3: 'Enabled / fired' }

/** `logStatus` when logging is off; otherwise it is the percentage of space free. */
const LOG_OFF = 101

export interface Packet {
  uid: number
  fw: number
  rx: number
  /** ms since the flight computer started. */
  timeMPU: number
  status: number
  /** m. Not documented whether above the launch site or sea level. */
  altitude: number
  /** m/s, upwards. */
  speedVert: number
  /** m/s² */
  accel: number
  /** Degrees, 0-255. Not documented what from. */
  angle: number
  battVoltage: number
  /** s. Negative in the document's example, so presumably counting down to launch. */
  flightTime: number
  pyroA: number
  pyroB: number
  pyroC: number
  /** % of log space free; null when logging is off. */
  logFree: number | null
  gpsLat: number
  gpsLng: number
  gpsState: number
  warnCode: number
  /** The flight computer's own maximums. Each packet carries one of the three; the others are null. */
  maxAltitude: number | null
  maxSpeedVert: number | null
  maxAccel: number | null
  /** mV; null when not set up. */
  userIn1: number | null
  userIn2: number | null
}

const PEAK_OFFSET = 34
const PEAK_IDS = { A: 'maxAltitude', S: 'maxSpeedVert', G: 'maxAccel' } as const
/**
 * The document gives both "value×10" and an example that isn't divided, and
 * steady-rs leaves the number raw. The Reperix sends the same three values the
 * same way, where dividing by 10 matches its recorded flight. Not yet confirmed
 * on a Fluctus: its maximum altitude should come out close to the highest altitude sent.
 */
const PEAK_SCALE = 10

export function decodePayload(payload: Uint8Array): Packet {
  if (payload.length < PAYLOAD_MIN_BYTES) throw new Error(`payload too short: ${payload.length} bytes`)
  const v = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
  const i24 = (offset: number) => v.getUint16(offset, true) | (v.getInt8(offset + 2) << 16)
  const inputs = payload.length >= PAYLOAD_WITH_INPUTS
  const pyros = v.getUint8(22)
  const log = v.getInt8(23)

  const packet: Packet = {
    uid: v.getUint16(0, true),
    fw: v.getUint16(2, true),
    rx: v.getUint8(4),
    timeMPU: v.getInt32(5, true),
    status: v.getUint8(9),
    altitude: i24(10),
    speedVert: v.getInt16(13, true),
    accel: v.getInt16(15, true) / 10,
    angle: v.getUint8(17),
    battVoltage: v.getInt16(18, true),
    flightTime: v.getInt16(20, true) / 10,
    pyroA: pyros & 3,
    pyroB: (pyros >> 2) & 3,
    pyroC: (pyros >> 4) & 3,
    logFree: log === LOG_OFF ? null : log,
    gpsLat: v.getInt32(24, true) / 1e6,
    gpsLng: v.getInt32(28, true) / 1e6,
    gpsState: v.getInt8(32),
    warnCode: v.getUint8(33),
    maxAltitude: null,
    maxSpeedVert: null,
    maxAccel: null,
    userIn1: inputs ? v.getInt16(38, true) : null,
    userIn2: inputs ? v.getInt16(40, true) : null,
  }
  const id = String.fromCharCode(v.getUint8(PEAK_OFFSET))
  if (Object.hasOwn(PEAK_IDS, id)) packet[PEAK_IDS[id as keyof typeof PEAK_IDS]] = i24(PEAK_OFFSET + 1) / PEAK_SCALE
  return packet
}

const pyro = (state: number) => PYRO_STATES[state] ?? `Unknown (${state})`
const orDash = (v: number | null, text: (v: number) => string) => (v === null ? '—' : text(v))

function peak(p: Packet): string {
  if (p.maxAltitude !== null) return `Max altitude ${p.maxAltitude} m`
  if (p.maxSpeedVert !== null) return `Max vertical speed ${p.maxSpeedVert} m/s`
  if (p.maxAccel !== null) return `Max acceleration ${p.maxAccel} m/s²`
  return '—'
}

/** Every field, in the order sent. */
export function details(p: Packet): [label: string, value: string][] {
  return [
    ['Unit ID', String(p.uid)],
    ['Firmware', String(p.fw)],
    ['RX', String(p.rx)],
    ['Time (MPU)', `${p.timeMPU} ms`],
    ['Status', flightStage(p.status)],
    ['Altitude', `${p.altitude} m`],
    ['Vertical speed', `${p.speedVert} m/s`],
    ['Acceleration', `${p.accel.toFixed(1)} m/s²`],
    ['Angle', `${p.angle}°`],
    ['Battery', `${p.battVoltage} mV (${(p.battVoltage / 1000).toFixed(3)} V)`],
    ['Flight time', `${p.flightTime.toFixed(1)} s`],
    ['Pyro A', pyro(p.pyroA)],
    ['Pyro B', pyro(p.pyroB)],
    ['Pyro C', pyro(p.pyroC)],
    ['Log space free', p.logFree === null ? 'Logging off' : `${p.logFree}%`],
    ['GPS Lat', `${p.gpsLat.toFixed(6)}°`],
    ['GPS Lng', `${p.gpsLng.toFixed(6)}°`],
    ['GPS State', String(p.gpsState)],
    ['Warnings', `0x${p.warnCode.toString(16).padStart(2, '0')}`],
    ['Message', peak(p)],
    ['User input 1', orDash(p.userIn1, v => `${v} mV`)],
    ['User input 2', orDash(p.userIn2, v => `${v} mV`)],
  ]
}
