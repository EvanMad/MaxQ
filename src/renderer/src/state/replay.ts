import { useSyncExternalStore } from 'react'
import type { ReplayState } from '@shared/ipc'

/** The replay's state as main last reported it. Playback itself runs in the main process. */

const EMPTY: ReplayState = {
  status: 'empty', name: null, position: 0, total: 0,
  elapsedMs: 0, durationMs: 0, frameTime: null, speed: 1,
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

/** `m:ss`, or `h:mm:ss` past an hour. */
export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60))
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`
}
