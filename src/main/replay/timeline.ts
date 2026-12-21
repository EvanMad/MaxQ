import type { Driver } from '@shared/drivers'
import type { FrameRow } from '@shared/ipc'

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
const HEX_RE = /^[0-9a-fA-F]+$/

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

/** True if the hex is a whole number of bytes and long enough for the driver to decode. */
export function isPlayableHex(hex: string, driver: Driver): boolean {
  return hex.length >= driver.minPayloadBytes * 2 && hex.length % 2 === 0 && HEX_RE.test(hex)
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
