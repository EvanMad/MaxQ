import { useSyncExternalStore } from 'react'
import type { FrameRow } from '@shared/ipc'
import { decodePayload, hexToBytes, type Packet } from '@shared/packet'

/**
 * The renderer's one copy of received telemetry: recent history from the
 * database plus every frame received live, decoded once and shared by every
 * page. Pages keep their data when you navigate away and back.
 */

/** How many frames the renderer keeps. Pages that show fewer take the newest. */
export const HISTORY_LIMIT = 500

export interface ParsedFrame {
  id: number
  timestamp: string
  packet: Packet
  rssi: number | null
  snr: number | null
  rawHex: string
}

/** Oldest first. Replaced, never mutated, so it can be compared by reference. */
let frames: readonly ParsedFrame[] = []
const listeners = new Set<() => void>()
let started = false

function toParsedFrame(row: FrameRow): ParsedFrame | null {
  try {
    return {
      id: row.id,
      timestamp: row.ts,
      packet: decodePayload(hexToBytes(row.raw_hex)),
      rssi: row.rssi,
      snr: row.snr,
      rawHex: row.raw_hex,
    }
  } catch {
    return null // not a decodable payload
  }
}

function publish(next: readonly ParsedFrame[]): void {
  frames = next.length > HISTORY_LIMIT ? next.slice(-HISTORY_LIMIT) : next
  listeners.forEach(l => l())
}

/** Loads history and starts listening for frames. Safe to call more than once. */
export function startTelemetry(): void {
  if (started || !window.api) return
  started = true

  // Listen before loading history, so nothing received during the load is lost.
  let pending: ParsedFrame[] | null = []
  window.api.onSerialEvent(event => {
    if (event.type !== 'frame') return
    const frame = toParsedFrame(event.frame)
    if (!frame) return
    if (pending) pending.push(frame)
    else publish([...frames, frame])
  })

  window.api
    .getFrames(HISTORY_LIMIT)
    .catch(() => [] as FrameRow[])
    .then(rows => {
      const history = rows.flatMap(r => toParsedFrame(r) ?? []).reverse()
      const lastId = history.at(-1)?.id ?? -Infinity
      const live = pending!.filter(f => f.id > lastId) // the load may already include some
      pending = null
      publish([...history, ...live])
    })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Recent frames, oldest first. */
export function useFrames(): readonly ParsedFrame[] {
  return useSyncExternalStore(subscribe, () => frames)
}
