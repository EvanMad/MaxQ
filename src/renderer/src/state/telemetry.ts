import { useSyncExternalStore } from 'react'
import { FRAME_HISTORY_LIMIT, type FrameRow } from '@shared/ipc'
import { decodePayload, hexToBytes, type Packet } from '@shared/packet'

/**
 * The renderer's one copy of telemetry: the active flight's recent frames,
 * then every frame as it arrives, live from the radio or from a replay. Ending
 * a flight leaves its frames here until the next flight or replay.
 * Decoded once and shared by every page, so pages keep their data when you
 * navigate away and back.
 */

/** How many frames the renderer keeps. Pages that show fewer take the newest. */
export const HISTORY_LIMIT = FRAME_HISTORY_LIMIT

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

/** Frames that arrive while history is loading; null when no load is running. */
let pending: ParsedFrame[] | null = null
/** Bumped by every reset, so a history load that finishes late is ignored. */
let generation = 0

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

function decodeAll(rows: readonly FrameRow[]): ParsedFrame[] {
  return rows.flatMap(r => toParsedFrame(r) ?? [])
}

function publish(next: readonly ParsedFrame[]): void {
  frames = next.length > HISTORY_LIMIT ? next.slice(-HISTORY_LIMIT) : next
  listeners.forEach(l => l())
}

/** Replaces everything on screen with the active flight's recent frames (none without a flight). */
function loadHistory(): void {
  const gen = ++generation
  pending = []
  publish([])
  window.api
    .getFrames(HISTORY_LIMIT)
    .catch(() => [] as FrameRow[])
    .then(rows => {
      if (gen !== generation) return // reset again since
      const history = decodeAll(rows).reverse()
      const lastId = history.at(-1)?.id ?? -Infinity
      const live = (pending ?? []).filter(f => f.id > lastId) // the load may already include some
      pending = null
      publish([...history, ...live])
    })
}

/** Starts listening for frames and loads history. Safe to call more than once. */
export function startTelemetry(): void {
  if (started || !window.api) return
  started = true

  // Listen before loading history, so nothing received during the load is lost.
  window.api.onTelemetry(event => {
    if (event.type === 'reset') {
      if (event.frames) {
        generation++
        pending = null
        publish(decodeAll(event.frames))
      } else {
        loadHistory()
      }
    } else if (event.type === 'frame') {
      const frame = toParsedFrame(event.frame)
      if (!frame) return
      if (pending) pending.push(frame)
      else publish([...frames, frame])
    }
  })

  loadHistory()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Recent frames, oldest first. */
export function useFrames(): readonly ParsedFrame[] {
  return useSyncExternalStore(subscribe, () => frames)
}
