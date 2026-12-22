import { DRIVERS, type Channel } from '@shared/drivers'
import type { ParsedFrame } from '@/state/telemetry'

/** A channel, as a panel shows or plots it. */
export type Series = Channel

/** Every channel of every driver. One key always means the same thing. */
export const SERIES: readonly Series[] = [...new Map(DRIVERS.flatMap(d => d.channels.map(c => [c.key, c] as const))).values()]

export function seriesByKey(key: string): Series {
  return SERIES.find(s => s.key === key) ?? SERIES[0]
}

export function valueOf(s: Series, frame: ParsedFrame): number | null {
  return frame.values[s.key] ?? null
}

/** The value to show as current: the newest frame's or, for an intermittent series, the last one sent. */
export function latestValue(s: Series, frames: readonly ParsedFrame[]): number | null {
  const frame = s.intermittent ? frames.findLast(f => valueOf(s, f) !== null) : frames.at(-1)
  return frame ? valueOf(s, frame) : null
}

export function formatValue(s: Series, v: number | null | undefined): string {
  if (s.states && v != null) return s.states[v] ?? `Unknown (${v})`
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

/** As `recent`, for several devices' frames on one clock: within `seconds` of the newest from any of them. */
export function recentTogether(
  lists: readonly (readonly ParsedFrame[])[],
  seconds: number,
): { frames: readonly ParsedFrame[]; times: number[] }[] {
  const all = lists.flatMap((frames, list) => frames.map(frame => ({ frame, list }))).sort((a, b) => a.frame.id - b.frame.id)
  const { frames, times } = recent(all.map(f => f.frame), seconds)
  const out = lists.map(() => ({ frames: [] as ParsedFrame[], times: [] as number[] }))
  const skipped = all.length - frames.length
  frames.forEach((frame, i) => {
    const mine = out[all[skipped + i].list]
    mine.frames.push(frame)
    mine.times.push(times[i])
  })
  return out
}
