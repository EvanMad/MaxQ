import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ReplayState, ReplayTimeline } from '@shared/ipc'

/** The replay's state as main last reported it. Playback itself runs in the main process. */

const EMPTY: ReplayState = {
  status: 'empty', name: null, load: 0, position: 0, total: 0,
  elapsedMs: 0, durationMs: 0, frameTime: null, silenceMs: 0, speed: 1,
}

let state = EMPTY
const listeners = new Set<() => void>()
let started = false

function set(next: ReplayState): void {
  state = next
  listeners.forEach(l => l())
}

/** Starts following the replay's state. Safe to call more than once. */
export function startReplayState(): void {
  if (started || !window.api) return
  started = true
  window.api.replay.onState(set)
  window.api.replay.getState().then(set)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useReplay(): ReplayState {
  return useSyncExternalStore(subscribe, () => state)
}

/** What the loaded recording holds; null until known. */
export function useReplayTimeline(): ReplayTimeline | null {
  const { status, load } = useReplay()
  const wanted = status === 'empty' ? null : load
  const [known, setKnown] = useState<{ load: number; timeline: ReplayTimeline | null } | null>(null)
  useEffect(() => {
    if (wanted === null) return
    let stale = false
    void window.api.replay.getTimeline().then(timeline => !stale && setKnown({ load: wanted, timeline }))
    return () => {
      stale = true
    }
  }, [wanted])
  return known?.load === wanted ? known.timeline : null
}

/** `m:ss`, or `h:mm:ss` past an hour. */
export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60))
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`
}

/** A length in words, for lists: `45s`, `22m 51s`, `1h 05m`. */
export function formatLength(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}
