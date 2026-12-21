import { useSyncExternalStore } from 'react'
import type { MapDownload } from '@shared/ipc'

/** The map download as main last reported it. It carries on when its page is closed. */

let state: MapDownload = { status: 'idle' }
const listeners = new Set<() => void>()
let started = false

/** Starts following downloads. Safe to call more than once. */
export function startMapDownloadState(): void {
  if (started || !window.api) return
  started = true
  const set = (next: MapDownload) => {
    state = next
    listeners.forEach(l => l())
  }
  window.api.maps.onDownload(set)
  window.api.maps.getDownload().then(set)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useMapDownload(): MapDownload {
  return useSyncExternalStore(subscribe, () => state)
}
