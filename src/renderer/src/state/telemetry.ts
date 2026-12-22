import { useSyncExternalStore } from 'react'
import { FRAME_HISTORY_LIMIT, type FrameRow } from '@shared/ipc'
import type { Device, FlightSource } from '@shared/device'
import { driverById, type Driver, type Telemetry } from '@shared/drivers'

/**
 * The renderer's one copy of telemetry: the active flight's recent frames, each
 * device's apart,
 * then every frame as it arrives, live from the radio or from a replay. Ending
 * a flight leaves its frames here until the next flight or replay.
 * Decoded once and shared by every page, so pages keep their data when you
 * navigate away and back.
 */

/** How many frames the renderer keeps from each device. Pages that show fewer take the newest. */
export const HISTORY_LIMIT = FRAME_HISTORY_LIMIT

/** A frame, read by its device's driver. */
export interface ParsedFrame extends Telemetry {
  id: number
  timestamp: string
  /** Its device's id. */
  device: string
  driver: Driver
}

/** What has been received from one device. */
export interface DeviceData {
  device: Device
  driver: Driver
  /** Oldest first. Replaced, never mutated, so it can be compared by reference. */
  frames: readonly ParsedFrame[]
  /** When its newest frame arrived, in epoch ms; null with no frames. */
  lastReceived: number | null
}

/** The devices of the flight or replay on screen, in the order they were set up. Replaced, never mutated. */
let data: readonly DeviceData[] = []
/** The flight they are from; null with nothing on screen. */
let source: FlightSource | null = null
const listeners = new Set<() => void>()
let started = false

/** Frames that arrive while history is loading, and when; null when no load is running. */
let pending: { row: FrameRow; at: number }[] | null = null
/** Bumped by every reset, so a history load that finishes late is ignored. */
let generation = 0

/** Adds frames, oldest first, to their devices'. `at` is when they arrived; null if they are from before now. */
export function addFrames(to: readonly DeviceData[], rows: readonly FrameRow[], at: number | null): readonly DeviceData[] {
  return to.map(d => {
    const added = rows.flatMap((row): ParsedFrame[] => {
      const packet = row.device === d.device.id ? d.driver.read(row.raw) : null
      return packet ? [{ ...packet, id: row.id, timestamp: row.ts, device: row.device, driver: d.driver }] : []
    })
    if (added.length === 0) return d
    const frames = [...d.frames, ...added]
    return {
      ...d,
      frames: frames.length > HISTORY_LIMIT ? frames.slice(-HISTORY_LIMIT) : frames,
      lastReceived: at ?? Date.now() - msSince(added.at(-1)!.timestamp),
    }
  })
}

/** The devices in `list`, keeping what `from` already has from each. */
export function withDevices(list: readonly Device[], from: readonly DeviceData[] = []): readonly DeviceData[] {
  return list.flatMap((device): DeviceData[] => {
    const driver = driverById(device.driver)
    const { frames = [], lastReceived = null } = from.find(d => d.device.id === device.id) ?? {}
    return driver ? [{ device, driver, frames, lastReceived }] : []
  })
}

function publish(next: readonly DeviceData[], from = source): void {
  data = next
  source = from
  listeners.forEach(l => l())
}

/** Replaces everything on screen with the active flight's recent frames (none without a flight). */
function loadHistory(): void {
  const gen = ++generation
  pending = []
  publish([], null)
  window.api
    .getFrames(HISTORY_LIMIT)
    .catch(() => ({ source: null, frames: [] as FrameRow[] }))
    .then(loaded => {
      if (gen !== generation) return // reset again since
      const lastId = loaded.frames[0]?.id ?? -Infinity
      let next = addFrames(withDevices(loaded.source?.devices ?? []), [...loaded.frames].reverse(), null)
      // The load may already include some.
      for (const { row, at } of pending ?? []) if (row.id > lastId) next = addFrames(next, [row], at)
      pending = null
      publish(next, loaded.source)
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
        publish(addFrames(withDevices(event.source.devices), event.frames, null), event.source)
      } else {
        loadHistory()
      }
    } else if (event.type === 'devices') {
      if (!pending) publish(withDevices(event.devices, data), source && { ...source, devices: event.devices }) // a load brings its own
    } else if (pending) {
      pending.push({ row: event.frame, at: Date.now() }) // read once its device is known
    } else {
      publish(addFrames(data, [event.frame], Date.now()))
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

/** Everything received in the flight or replay on screen, by device. Never mix two devices' values. */
export function useTelemetry(): readonly DeviceData[] {
  return useSyncExternalStore(subscribe, () => data)
}

/** The flight that telemetry is from: the active one, the last one, or the replay's. Null with nothing on screen. */
export function useTelemetrySource(): FlightSource | null {
  return useSyncExternalStore(subscribe, () => source)
}
