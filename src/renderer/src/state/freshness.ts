import type { LinkTiming } from '@shared/device'
import { REPERIX_LINK } from '@shared/reperix'
import { createContext, useContext, useEffect, useState } from 'react'
import { useReplay } from './replay'
import { msSince, useFrames, useLastReceived } from './telemetry'

/** How old the data on screen is, so old values are never mistaken for live ones. */

export type LinkLevel = 'live' | 'late' | 'lost'

export function linkLevel(ageMs: number, timing: LinkTiming): LinkLevel {
  return ageMs >= timing.lostMs ? 'lost' : ageMs >= timing.lateMs ? 'late' : 'live'
}

export interface Freshness {
  level: LinkLevel
  /** Time since the last packet, in recording time during a replay; null with no packets. */
  ageMs: number | null
  /** How long ago a packet with this receive time arrived, on the same clock. */
  since(timestamp: string): number
}

const NONE: Freshness = { level: 'live', ageMs: null, since: () => 0 }

/** For the panels on a page, so they share one clock. */
export const FreshnessContext = createContext(NONE)
export const useFreshness = () => useContext(FreshnessContext)

/** Works out the freshness, and re-renders the caller each second to keep it current. */
export function useFreshnessClock(): Freshness {
  const replay = useReplay()
  const replaying = replay.status !== 'empty'
  const lastReceived = useLastReceived()
  const newest = useFrames().at(-1)
  const ticking = !replaying && lastReceived !== null

  const [, tick] = useState(0)
  useEffect(() => {
    if (!ticking) return
    const id = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [ticking])

  if (!newest) return NONE
  if (replaying) {
    // Frames arrive ahead of the state that counts them; until it does, the newest has only just come.
    const ageMs = replay.frameTime === newest.timestamp ? replay.silenceMs : 0
    return { level: linkLevel(ageMs, REPERIX_LINK), ageMs, since: ts => msSince(ts, newest.timestamp) + ageMs }
  }
  const ageMs = lastReceived === null ? null : Math.max(0, Date.now() - lastReceived)
  return { level: ageMs === null ? 'live' : linkLevel(ageMs, REPERIX_LINK), ageMs, since: ts => msSince(ts) }
}
