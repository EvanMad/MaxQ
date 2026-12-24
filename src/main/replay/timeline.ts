import type { Device } from '@shared/device'
import { driverById } from '@shared/drivers'
import type { FrameRow, LaunchSpan, ReplayTimeline } from '@shared/ipc'
import type { RecordedFrame } from '../rpd/format'

/**
 * Working with recorded frames' times. Pure functions, no file access, so
 * they can be tested.
 */

/** A silence longer than this, or a clock going backwards, starts a new session. */
export const SESSION_GAP_MS = 10 * 60_000
/** How long a replay pauses at the break between two sessions. */
export const SESSION_BREAK_MS = 2000

const DAY_MS = 86_400_000
const TS_RE = /^(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)$/

/** `HH:MM:SS.mmm` to milliseconds since midnight; null if it is not that shape. */
export function timeOfDayMs(ts: string): number | null {
  const m = TS_RE.exec(ts.trim())
  if (!m) return null
  return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000
}

/**
 * When each frame plays, in ms from the first. Timestamps carry no date, so a
 * clock that goes backwards is taken as passing midnight. Silences play at
 * their real length, since losing signal is part of the flight; only the break
 * between two sessions is skipped, to SESSION_BREAK_MS. Frames with unreadable timestamps play straight after the one before.
 */
export function playbackOffsets(frames: readonly Pick<FrameRow, 'ts'>[]): number[] {
  const offsets: number[] = []
  let elapsed = 0
  let prev: number | null = null
  for (const f of frames) {
    const t = timeOfDayMs(f.ts)
    if (t !== null && prev !== null) {
      let gap = t - prev
      if (gap < 0) gap += DAY_MS
      elapsed += gap > SESSION_GAP_MS ? SESSION_BREAK_MS : gap
    }
    if (t !== null) prev = t
    offsets.push(elapsed)
  }
  return offsets
}

/** How many frames have played at `ms`. */
export function playedBy(offsets: readonly number[], ms: number): number {
  let lo = 0
  let hi = offsets.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (offsets[mid] <= ms) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * From launch to landing, by one device's word. It has to say so twice running,
 * as packets carry no checksum and a damaged one could say anything.
 */
function launchOf(said: readonly { ms: number; flying: boolean }[]): LaunchSpan | null {
  const up = said.findIndex((s, i) => s.flying && said[i + 1]?.flying)
  if (up < 0) return null
  const down = said.findIndex((s, i) => i > up && !s.flying && !(said[i + 1]?.flying ?? false))
  return { startMs: said[Math.max(0, up - 1)].ms, endMs: said[down < 0 ? said.length - 1 : down].ms, landed: down >= 0 }
}

type TimedFrame = Pick<RecordedFrame, 'device' | 'packet'>

/** From the first device to launch until the last to land or fall silent. */
export function launchSpan(frames: readonly TimedFrame[], offsets: readonly number[], devices: readonly Pick<Device, 'id'>[]): LaunchSpan | null {
  const spans = devices.flatMap(({ id }) => {
    const said = frames.flatMap(({ device, packet: { flying } }, i) => (device === id && flying !== null ? [{ ms: offsets[i], flying }] : []))
    return launchOf(said) ?? []
  })
  if (spans.length === 0) return null
  const last = spans.reduce((a, b) => (b.endMs > a.endMs ? b : a))
  return { startMs: Math.min(...spans.map(s => s.startMs)), endMs: last.endMs, landed: last.landed }
}

export function describeTimeline(frames: readonly TimedFrame[], offsets: readonly number[], devices: readonly Device[]): ReplayTimeline {
  return {
    durationMs: offsets.at(-1) ?? 0,
    launch: launchSpan(frames, offsets, devices),
    altitude: devices.map(d => ({
      device: d.id,
      points: frames.flatMap(({ device, packet }, i) => {
        const altitude = packet.values.altitude ?? null
        return device === d.id && altitude !== null ? [[offsets[i], altitude] as const] : []
      }),
      gapMs: driverById(d.driver)!.link.lateMs,
    })),
  }
}

/** Frames earlier than this before the flight's start are taken as being from the next day. */
const START_TOLERANCE_MS = 60_000

/**
 * Full UTC receive times (ISO 8601) for a flight's frames. Frames store only
 * the time of day, so the date comes from the flight's start and moves on a
 * day each time the clock goes backwards (see docs/rpd-format.md). Null for
 * frames whose time can't be read.
 */
export function receivedAtTimes(startedAt: string, frames: readonly Pick<FrameRow, 'ts'>[]): (string | null)[] {
  const start = Date.parse(startedAt)
  if (Number.isNaN(start)) return frames.map(() => null)
  let day = start - (start % DAY_MS) // UTC midnight on the start date
  let prev: number | null = null
  return frames.map(f => {
    const t = timeOfDayMs(f.ts)
    if (t === null) return null
    if (prev === null ? day + t < start - START_TOLERANCE_MS : t < prev) day += DAY_MS
    prev = t
    return new Date(day + t).toISOString()
  })
}
