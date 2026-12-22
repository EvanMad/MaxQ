import type { LinkTiming } from '@shared/drivers'
import type { ReplayState } from '@shared/ipc'
import { createContext, useContext, useEffect, useState } from 'react'
import { useReplay } from './replay'
import { msSince, useTelemetry, type DeviceData } from './telemetry'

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

export const NO_PACKETS: Freshness = { level: 'live', ageMs: null, since: () => 0 }

/** For the panels on a page, so they share one clock. */
export const FreshnessContext = createContext(NO_PACKETS)
/** Every device's, by its id, for panels that show several. */
export const FreshnessByDevice = createContext<ReadonlyMap<string, Freshness>>(new Map())
export const useFreshness = () => useContext(FreshnessContext)

export function liveFreshness({ driver, frames, lastReceived }: DeviceData, now: number): Freshness {
  if (frames.length === 0 || lastReceived === null) return NO_PACKETS
  const ageMs = Math.max(0, now - lastReceived)
  return { level: linkLevel(ageMs, driver.link), ageMs, since: ts => msSince(ts) }
}

/**
 * In a replay, the time is that of the newest frame from any device, and
 * however long the recording has been silent since.
 */
export function replayFreshness(
  { driver, frames }: DeviceData,
  all: readonly DeviceData[],
  replay: Pick<ReplayState, 'frameTime' | 'silenceMs'>,
): Freshness {
  const own = frames.at(-1)
  if (!own) return NO_PACKETS
  const newest = all.map(d => d.frames.at(-1)).reduce((a, b) => (b && (!a || b.id > a.id) ? b : a)) ?? own
  // Frames arrive ahead of the state that counts them; until it does, the newest has only just come.
  const silenceMs = replay.frameTime === newest.timestamp ? replay.silenceMs : 0
  const since = (ts: string) => msSince(ts, newest.timestamp) + silenceMs
  const ageMs = since(own.timestamp)
  return { level: linkLevel(ageMs, driver.link), ageMs, since }
}

/** Works out each device's freshness, by its id, and re-renders the caller each second to keep it current. */
export function useFreshnessClock(): ReadonlyMap<string, Freshness> {
  const replay = useReplay()
  const replaying = replay.status !== 'empty'
  const data = useTelemetry()
  const ticking = !replaying && data.some(d => d.lastReceived !== null)

  const [, tick] = useState(0)
  useEffect(() => {
    if (!ticking) return
    const id = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [ticking])

  return new Map(data.map(d => [d.device.id, replaying ? replayFreshness(d, data, replay) : liveFreshness(d, Date.now())]))
}

/** The most overdue, for warnings about the whole flight. */
export function worstLevel(all: Iterable<Freshness>): LinkLevel {
  const levels = new Set([...all].map(f => f.level))
  return levels.has('lost') ? 'lost' : levels.has('late') ? 'late' : 'live'
}
