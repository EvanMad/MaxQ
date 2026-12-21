import type { ParsedFrame } from '@/state/telemetry'

/**
 * The values a panel can show or plot, each read from a frame in display
 * units. Panels refer to a series by key, and saved layouts store the key, so
 * keep keys stable.
 */
export interface Series {
  key: string
  label: string
  unit: string
  digits: number
  /** Line colour on charts. */
  color: string
  get: (f: ParsedFrame) => number | null
  /** Sent only in some packets, so the newest value may be a few packets old. */
  intermittent?: boolean
}

export const SERIES = [
  { key: 'altitude', label: 'Altitude',     unit: 'm',    digits: 0, color: '#34d399', get: f => f.packet.altitude },
  { key: 'agl',      label: 'Height (AGL)', unit: 'm',    digits: 0, color: '#2dd4bf', get: f => f.packet.altitude - f.packet.originAlt },
  { key: 'speed',    label: 'Speed',        unit: 'm/s',  digits: 0, color: '#60a5fa', get: f => f.packet.speed },
  { key: 'accel',    label: 'Acceleration', unit: 'm/s²', digits: 1, color: '#f59e0b', get: f => f.packet.accelGlob },
  { key: 'angle',    label: 'Angle',        unit: '°',    digits: 0, color: '#a78bfa', get: f => f.packet.angle },
  { key: 'roll',     label: 'Roll',         unit: '°',    digits: 0, color: '#fbbf24', get: f => f.packet.roll },
  { key: 'battery',  label: 'Battery',      unit: 'V',    digits: 2, color: '#f472b6', get: f => f.packet.battVolt / 1000 },
  { key: 'sats',     label: 'GPS satellites', unit: '',   digits: 0, color: '#38bdf8', get: f => f.packet.gpsSats },
  { key: 'hdop',     label: 'GPS HDOP',     unit: '',     digits: 0, color: '#94a3b8', get: f => f.packet.gpsHdop },
  { key: 'rssi',     label: 'RSSI',         unit: 'dBm',  digits: 0, color: '#c084fc', get: f => f.rssi },
  { key: 'snr',      label: 'SNR',          unit: 'dB',   digits: 1, color: '#818cf8', get: f => f.snr },
  { key: 'maxAltitude', label: 'Max altitude', unit: 'm', digits: 0, color: '#34d399', intermittent: true, get: f => f.packet.maxAltitude },
  { key: 'maxSpeed', label: 'Max speed',    unit: 'm/s',  digits: 0, color: '#60a5fa', intermittent: true, get: f => f.packet.maxSpeed },
  { key: 'maxAccel', label: 'Max acceleration', unit: 'm/s²', digits: 1, color: '#f59e0b', intermittent: true, get: f => f.packet.maxAccel },
] as const satisfies readonly Series[]

export type SeriesKey = (typeof SERIES)[number]['key']

export function seriesByKey(key: string): Series {
  return SERIES.find(s => s.key === key) ?? SERIES[0]
}

/** The value to show as current: the newest frame's or, for an intermittent series, the last one sent. */
export function latestValue(s: Series, frames: readonly ParsedFrame[]): number | null {
  const frame = s.intermittent ? frames.findLast(f => s.get(f) !== null) : frames.at(-1)
  return frame ? s.get(frame) : null
}

export function formatValue(s: Series, v: number | null | undefined): string {
  return v == null || !Number.isFinite(v)
    ? '—'
    : v.toLocaleString(undefined, { minimumFractionDigits: s.digits, maximumFractionDigits: s.digits })
}

/** Seconds since midnight, from a frame's `HH:MM:SS.mmm` receive time. */
function secondsOfDay(ts: string): number {
  const [h, m, s] = ts.split(':')
  return Number(h) * 3600 + Number(m) * 60 + Number(s)
}

/**
 * Receive times in seconds, oldest first. Frames carry only a time of day, so
 * a time earlier than the one before it means the day turned over.
 */
export function frameTimes(frames: readonly ParsedFrame[]): number[] {
  let day = 0
  let prev = -Infinity
  return frames.map(f => {
    const t = secondsOfDay(f.timestamp)
    if (t < prev) day += 86400
    prev = t
    return t + day
  })
}

/** Chart time windows, in seconds; 0 means every frame in memory. */
export const WINDOWS = [
  { value: '30', label: '30 s' },
  { value: '60', label: '1 min' },
  { value: '120', label: '2 min' },
  { value: '300', label: '5 min' },
  { value: '0', label: 'All' },
] as const

/** The frames within `seconds` of the newest, with their times. */
export function recent(frames: readonly ParsedFrame[], seconds: number): { frames: readonly ParsedFrame[]; times: number[] } {
  const times = frameTimes(frames)
  if (seconds <= 0 || times.length === 0) return { frames, times }
  const from = times.at(-1)! - seconds
  let i = times.length - 1
  while (i > 0 && times[i - 1] >= from) i--
  return { frames: frames.slice(i), times: times.slice(i) }
}
