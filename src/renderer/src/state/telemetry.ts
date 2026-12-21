import { useSyncExternalStore } from 'react'
import { FRAME_HISTORY_LIMIT, type FrameRow } from '@shared/ipc'
import type { Position } from '@shared/device'
import { decodePayload, hexToBytes, type Packet } from '@shared/packet'
import { reperixPosition } from '@shared/reperix'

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
  /** Null when the tracker had no position to send. */
  position: Position | null
  rssi: number | null
  snr: number | null
  rawHex: string
}

/** Oldest first. Replaced, never mutated, so it can be compared by reference. */
let frames: readonly ParsedFrame[] = []
const listeners = new Set<() => void>()
let started = false
/** When the newest frame arrived, in epoch ms; null with no frames. */
let lastReceived: number | null = null

/** Frames that arrive while history is loading; null when no load is running. */
let pending: ParsedFrame[] | null = null
/** Bumped by every reset, so a history load that finishes late is ignored. */
let generation = 0

function toParsedFrame(row: FrameRow): ParsedFrame | null {
  try {
    const packet = decodePayload(hexToBytes(row.raw_hex))
    return {
      id: row.id,
      timestamp: row.ts,
      packet,
      position: reperixPosition(packet),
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
  lastReceived = null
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
      const newest = history.at(-1)
      if (newest) lastReceived ??= Date.now() - msSince(newest.timestamp)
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
        lastReceived = null
        publish(decodeAll(event.frames))
      } else {
        loadHistory()
      }
    } else if (event.type === 'frame') {
      const frame = toParsedFrame(event.frame)
      if (!frame) return
      lastReceived = Date.now()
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

const DAY_MS = 86_400_000
/** A time up to this far ahead is taken as clocks disagreeing, not as yesterday. */
const CLOCK_SLACK_MS = 60_000

function timeOfDay(ts: string): number {
  const [h, m, s] = ts.split(':')
  return (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000
}

/**
 * Milliseconds from a frame's receive time to `until`, another receive time, or
 * now. Receive times have no date, so this is only right for less than a day.
 */
export function msSince(ts: string, until = new Date().toISOString().slice(11, 23)): number {
  const ms = Math.round((timeOfDay(until) - timeOfDay(ts) + DAY_MS) % DAY_MS)
  return ms > DAY_MS - CLOCK_SLACK_MS ? 0 : ms
}

/** When the newest frame arrived, in epoch ms; null with no frames. */
export function useLastReceived(): number | null {
  return useSyncExternalStore(subscribe, () => lastReceived)
}

/** The flight's frames, oldest first. */
export function useFrames(): readonly ParsedFrame[] {
  return useSyncExternalStore(subscribe, () => frames)
}
