/**
 * Receive times: when a frame arrived, as `HH:MM:SS.mmm` in UTC. They carry no date, so
 * the time between two is only known if it is less than a day.
 */

export const DAY_MS = 86_400_000

const TIME_RE = /^(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)$/

/** The receive time of something arriving now. */
export function receiveTimestamp(at = new Date()): string {
  return at.toISOString().slice(11, 23)
}

/** Milliseconds since midnight; null if it isn't a receive time. */
export function timeOfDayMs(ts: string): number | null {
  const m = TIME_RE.exec(ts.trim())
  if (!m) return null
  return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000
}
