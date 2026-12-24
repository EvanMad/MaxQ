import type { MapDownload } from '@shared/ipc'
import { createStore } from '@/lib/createStore'

/** The map download as main last reported it. It carries on when its page is closed. */

const download = createStore<MapDownload>({ status: 'idle' })
let started = false

/** Starts following downloads. Safe to call more than once. */
export function startMapDownloadState(): void {
  if (started || !window.api) return
  started = true
  window.api.maps.onDownload(download.set)
  window.api.maps.getDownload().then(download.set)
}

export function useMapDownload(): MapDownload {
  return download.use(s => s)
}
