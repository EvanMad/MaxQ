/**
 * A value that can be shown or plotted. Saved layouts refer to channels by key,
 * so keep keys stable.
 */
export interface Channel {
  key: string
  label: string
  unit: string
  digits: number
  /** Line colour on charts. */
  color: string
  /** What each value means, when they are states rather than amounts. */
  states?: Readonly<Record<number, string>>
  /** Several that belong together, for the panel that shows them all. */
  group?: 'pyro'
  /** Sent only in some packets, so the newest value may be a few packets old. */
  intermittent?: boolean
}

/**
 * Channels with the same meaning and unit whichever flight computer sends them,
 * so any of them can feed the same panel. A driver uses one only if its value
 * really is this; otherwise it defines its own, with its id as a prefix.
 */
const STANDARD = {
  altitude: { label: 'Altitude',       unit: 'm',    digits: 0, color: '#34d399' },
  /** Above the launch site. */
  agl:      { label: 'Height (AGL)',   unit: 'm',    digits: 0, color: '#2dd4bf' },
  /** In any direction, so never negative. */
  speed:    { label: 'Speed',          unit: 'm/s',  digits: 0, color: '#60a5fa' },
  /** Upwards, so negative when falling. */
  verticalSpeed: { label: 'Vertical speed', unit: 'm/s', digits: 0, color: '#60a5fa' },
  accel:    { label: 'Acceleration',   unit: 'm/s²', digits: 1, color: '#f59e0b' },
  /** 0-180, 90 with the rocket upright. */
  angle:    { label: 'Angle',          unit: '°',    digits: 0, color: '#a78bfa' },
  roll:     { label: 'Roll',           unit: '°',    digits: 0, color: '#fbbf24' },
  battery:  { label: 'Battery',        unit: 'V',    digits: 2, color: '#f472b6' },
  sats:     { label: 'GPS satellites', unit: '',     digits: 0, color: '#38bdf8' },
  hdop:     { label: 'GPS HDOP',       unit: '',     digits: 0, color: '#94a3b8' },
  /** Measured by the ground station, for each packet. */
  rssi:     { label: 'RSSI',           unit: 'dBm',  digits: 0, color: '#c084fc' },
  snr:      { label: 'SNR',            unit: 'dB',   digits: 1, color: '#818cf8' },
  /** The flight computer's own maximums, which cover moments whose packets were lost. */
  maxAltitude: { label: 'Max altitude',     unit: 'm',    digits: 0, color: '#34d399' },
  maxSpeed:    { label: 'Max speed',        unit: 'm/s',  digits: 0, color: '#60a5fa' },
  maxVerticalSpeed: { label: 'Max vertical speed', unit: 'm/s', digits: 0, color: '#60a5fa' },
  maxAccel:    { label: 'Max acceleration', unit: 'm/s²', digits: 1, color: '#f59e0b' },
} as const satisfies Record<string, Omit<Channel, 'key'>>

export type StandardKey = keyof typeof STANDARD

export function standard(key: StandardKey, options: Pick<Channel, 'intermittent'> = {}): Channel {
  return { key, ...STANDARD[key], ...options }
}
