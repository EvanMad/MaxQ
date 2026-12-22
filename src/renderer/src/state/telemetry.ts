import { useSyncExternalStore } from 'react'
import { FRAME_HISTORY_LIMIT, type FrameRow } from '@shared/ipc'
import type { Device } from '@shared/device'
import { driverById, type Driver, type Telemetry } from '@shared/drivers'

/**
 * The renderer's one copy of telemetry: the active flight's recent frames,
 * then every frame as it arrives, live from the radio or from a replay. Ending
 * a flight leaves its frames here until the next flight or replay.
 * Decoded once and shared by every page, so pages keep their data when you
 * navigate away and back.
 */

/** How many frames the renderer keeps. Pages that show fewer take the newest. */
export const HISTORY_LIMIT = FRAME_HISTORY_LIMIT

/** A frame, read by its device's driver. */
export interface ParsedFrame extends Telemetry {
  id: number
  timestamp: string
  device: Device
  driver: Driver
}

/** Oldest first. Replaced, never mutated, so it can be compared by reference. */
let frames: readonly ParsedFrame[] = []
/** The devices of the flight or replay on screen, by id. */
let devices: ReadonlyMap<string, Device> = new Map()
const listeners = new Set<() => void>()
let started = false
/** When the newest frame arrived, in epoch ms; null with no frames. */
let lastReceived: number | null = null

/** Frames that arrive while history is loading; null when no load is running. */
let pending: FrameRow[] | null = null
/** Bumped by every reset, so a history load that finishes late is ignored. */
let generation = 0

function toParsedFrame(row: FrameRow): ParsedFrame | null {
  const device = devices.get(row.device)
  const driver = device && driverById(device.driver)
  if (!driver) return null
  const packet = driver.read(row.raw)
  return packet && { ...packet, id: row.id, timestamp: row.ts, device, driver }
}

function decodeAll(rows: readonly FrameRow[]): ParsedFrame[] {
  return rows.flatMap(r => toParsedFrame(r) ?? [])
}

function setDevices(list: readonly Device[]): void {
  devices = new Map(list.map(d => [d.id, d]))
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
    .catch(() => ({ devices: [] as Device[], frames: [] as FrameRow[] }))
    .then(loaded => {
      if (gen !== generation) return // reset again since
      setDevices(loaded.devices)
      const history = decodeAll(loaded.frames).reverse()
      const lastId = history.at(-1)?.id ?? -Infinity
      const live = decodeAll((pending ?? []).filter(f => f.id > lastId)) // the load may already include some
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
        setDevices(event.devices)
        publish(decodeAll(event.frames))
      } else {
        loadHistory()
      }
    } else if (event.type === 'frame') {
      if (pending) {
        pending.push(event.frame) // read once its device is known
        lastReceived = Date.now()
        return
      }
      const frame = toParsedFrame(event.frame)
      if (!frame) return
      lastReceived = Date.now()
      publish([...frames, frame])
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
