import type { LinkTiming, Position } from './device'
import type { Packet } from './packet'

/** What is particular to the Reperix tracker, put in the app's own terms (device.ts). */

/** Packets normally arrive about every 0.6 s. */
export const REPERIX_LINK: LinkTiming = { lateMs: 5_000, lostMs: 15_000 }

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
