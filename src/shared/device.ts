/**
 * What the app needs from any tracker, in terms that don't depend on which one
 * it is. Each tracker's own module works these out from its packets.
 */

export interface Position {
  lat: number
  lng: number
  /** `gps`: measured. `estimated`: the tracker had no fix and worked it out some other way. */
  source: 'gps' | 'estimated'
}

/** How long without a packet before the link counts as late, then lost. Depends on how often the tracker sends. */
export interface LinkTiming {
  lateMs: number
  lostMs: number
}
