import { existsSync, mkdirSync } from 'fs'
import { basename, join } from 'path'
import { toDevice, type Device, type RocketRef } from '@shared/device'
import type { StreamEvent } from '@shared/drivers'
import {
  FLIGHT_LOCATION_MAX,
  FLIGHT_NAME_MAX,
  FLIGHT_NOTES_MAX,
  type FlightInfo,
  type FlightMeta,
  type FlightState,
  type FrameRow,
  type NewFlight,
  RECORDING_EXTENSION,
} from '@shared/ipc'
import { RpdWriter } from '../rpd/format'

/** How often, at most, a recording flight reports its frame count. */
export const FLIGHT_STATE_INTERVAL_MS = 1000

export interface FlightServiceOptions {
  /** Where flight databases are created: the recordings folder. */
  dir: string
  onChange(state: FlightState): void
  now?: () => Date
}

const two = (n: number) => String(n).padStart(2, '0')

/** `2026-06-19_1348_test-launch.rpd`, in local time, so files sort by when they were flown. */
export function flightFileName(name: string, at: Date): string {
  const slug =
    name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '') // accents
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40)
      .replace(/^-+|-+$/g, '') || 'flight'
  const date = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
  return `${date}_${two(at.getHours())}${two(at.getMinutes())}_${slug}${RECORDING_EXTENSION}`
}

/** Checks a new flight's details from the renderer; throws a readable error. */
export function validateNewFlight(input: unknown): Pick<NewFlight, 'name' | 'location' | 'notes'> {
  const { name, location, notes } = (input ?? {}) as Partial<Record<keyof NewFlight, unknown>>
  if (typeof name !== 'string' || !name.trim()) throw new Error('Give the flight a name')
  if (name.trim().length > FLIGHT_NAME_MAX) throw new Error(`Keep the name under ${FLIGHT_NAME_MAX} characters`)
  if (location !== undefined && typeof location !== 'string') throw new Error('Invalid location')
  if ((location ?? '').trim().length > FLIGHT_LOCATION_MAX) throw new Error(`Keep the location under ${FLIGHT_LOCATION_MAX} characters`)
  if (notes !== undefined && typeof notes !== 'string') throw new Error('Invalid notes')
  if ((notes ?? '').length > FLIGHT_NOTES_MAX) throw new Error(`Keep the notes under ${FLIGHT_NOTES_MAX} characters`)
  return { name: name.trim(), location: (location ?? '').trim(), notes: (notes ?? '').trim() }
}

interface Active {
  store: RpdWriter
  path: string
  meta: FlightMeta
  frames: number
  /** Of the newest message saved. */
  lastId: number
  /** How many packets couldn't be saved since then. */
  unsaved: number
}

/** A message that couldn't be saved, e.g. because the disk is full. */
export class UnsavedError extends Error {
  /** `frame`: it, if it is a packet, so it can still be shown. */
  constructor(message: string, readonly frame: FrameRow | null) {
    super(message)
  }
}

/**
 * The flight being recorded, if any. Everything the radios receive is saved into the
 * active flight's own `.rpd` recording; with no flight, nothing is recorded (and the
 * radio can't connect).
 */
export class FlightService {
  private current: Active | null = null
  private stateTimer: ReturnType<typeof setTimeout> | null = null
  private readonly now: () => Date

  constructor(private readonly opts: FlightServiceOptions) {
    this.now = opts.now ?? (() => new Date())
  }

  get active(): FlightInfo | null {
    const c = this.current
    return c ? { ...c.meta, file: basename(c.path), frames: c.frames } : null
  }

  /** Full path of the active flight's recording, so the library can leave it alone. */
  get activePath(): string | null {
    return this.current?.path ?? null
  }

  state(): FlightState {
    return { active: this.active }
  }

  start(input: Pick<NewFlight, 'name' | 'location' | 'notes'>, rocket: RocketRef, devices: readonly Device[]): FlightInfo {
    if (this.current) throw new Error('A flight is already being recorded')
    if (devices.length === 0) throw new Error('No devices to record')
    const { name, location, notes } = validateNewFlight(input)
    mkdirSync(this.opts.dir, { recursive: true })

    const at = this.now()
    const base = flightFileName(name, at)
    let path = join(this.opts.dir, base)
    const stem = base.slice(0, -RECORDING_EXTENSION.length)
    for (let n = 2; existsSync(path); n++) path = join(this.opts.dir, `${stem}-${n}${RECORDING_EXTENSION}`)

    const meta: FlightMeta = {
      name, location, notes, startedAt: at.toISOString(), endedAt: null,
      rocket: { id: rocket.id, name: rocket.name }, devices: devices.map(toDevice),
    }
    this.current = { store: RpdWriter.create(path, meta), path, meta, frames: 0, lastId: 0, unsaved: 0 }
    this.emit()
    return this.active!
  }

  /** Re-opens a flight the app stopped recording without ending it. */
  resume(path: string): FlightInfo {
    if (this.current) throw new Error('A flight is already being recorded')
    const store = RpdWriter.resume(path)
    const meta = store.flight()
    if (meta.endedAt) {
      store.close()
      throw new Error(`“${meta.name}” has already ended`)
    }
    this.current = { store, path, meta, frames: store.count(), lastId: store.recent(1)[0]?.id ?? 0, unsaved: 0 }
    this.emit()
    return this.active!
  }

  /** Marks the flight ended and closes its recording as one self-contained file. */
  end(): void {
    const c = this.current
    if (!c) return
    this.current = null
    try {
      c.store.finish(this.now().toISOString())
    } finally {
      this.emit()
    }
  }

  /** Makes a device part of the active flight, or updates it. Throws if it can't be. */
  putDevice(device: Device): void {
    const c = this.current
    if (!c) throw new Error('Start a flight first')
    c.store.putDevice(device)
    c.meta = c.store.flight()
    this.emit()
  }

  /**
   * Saves a message into the active flight. Returns it if it is a packet; null for anything
   * else, or without a flight. Throws an UnsavedError if it can't be saved.
   */
  record(device: string, ts: string, { kind, raw }: Pick<StreamEvent, 'kind' | 'raw'>): FrameRow | null {
    const c = this.current
    if (!c) return null
    let row: FrameRow | null
    try {
      row = c.store.insert(device, ts, kind, raw)
    } catch (err) {
      // Its id only puts it after what was saved and before what is saved next.
      const id = c.lastId + ++c.unsaved / 1e6
      throw new UnsavedError((err as Error).message, kind === 'packet' ? { id, ts, device, raw } : null)
    }
    if (row) {
      c.lastId = row.id
      c.unsaved = 0
    }
    if (kind !== 'packet') return null
    c.frames++
    this.scheduleEmit()
    return row
  }

  /** The active flight's most recent packets, up to `limit` from each device, newest first. */
  recent(limit: number): FrameRow[] {
    return this.current?.store.recent(limit) ?? []
  }

  /** Closes the recording without ending the flight, which can then be resumed. For app shutdown. */
  close(): void {
    const c = this.current
    this.current = null
    this.clearTimer()
    c?.store.close()
  }

  private scheduleEmit(): void {
    if (this.stateTimer) return
    this.stateTimer = setTimeout(() => {
      this.stateTimer = null
      this.opts.onChange(this.state())
    }, FLIGHT_STATE_INTERVAL_MS)
  }

  private emit(): void {
    this.clearTimer()
    this.opts.onChange(this.state())
  }

  private clearTimer(): void {
    if (this.stateTimer) clearTimeout(this.stateTimer)
    this.stateTimer = null
  }
}
