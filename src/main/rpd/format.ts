import Database from 'better-sqlite3'
import { closeSync, openSync } from 'fs'
import { basename } from 'path'
import type { Device, RocketRef } from '@shared/device'
import { driverById, type Driver, type StreamEvent, type Telemetry } from '@shared/drivers'
import type { FlightMeta, FrameRow } from '@shared/ipc'

/**
 * The `.rpd` recording format, version 2: one flight in one SQLite file.
 * docs/rpd-format.md is the specification; this module is the only code that
 * reads or writes the file, and checks what it reads against that spec.
 */

/** SQLite `application_id`: the ASCII bytes "RPD " (0x52 0x50 0x44 0x20). Marks a file as a recording. */
export const RPD_APPLICATION_ID = 0x52504420
/** SQLite `user_version`: the format version, and the only one this app reads. */
export const RPD_FORMAT_VERSION = 2

const SCHEMA = `
  CREATE TABLE flight (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    name       TEXT NOT NULL CHECK (length(name) > 0),
    notes      TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    ended_at   TEXT,
    location   TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE rocket (
    id   INTEGER PRIMARY KEY CHECK (id = 1),
    uid  TEXT NOT NULL,
    name TEXT NOT NULL
  );
  CREATE TABLE devices (
    id       INTEGER PRIMARY KEY,
    uid      TEXT NOT NULL UNIQUE,
    name     TEXT NOT NULL,
    driver   TEXT NOT NULL,
    settings TEXT NOT NULL DEFAULT '{}'
  );
  CREATE TABLE frames (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    device INTEGER NOT NULL REFERENCES devices (id),
    ts     TEXT    NOT NULL,
    kind   TEXT    NOT NULL CHECK (kind IN ('packet', 'status', 'unread')),
    raw    BLOB    NOT NULL
  );
`

/** A file that isn't a readable recording. The message says why, in words for the user. */
export class RpdError extends Error {}

/** A packet from a recording, already read by its device's driver. */
export interface RecordedFrame extends FrameRow {
  packet: Telemetry
}

export interface RpdContents {
  flight: FlightMeta
  /** Packets in the order received, leaving out anything their driver can't read. */
  frames: RecordedFrame[]
}

/** Bytes to text and back, one character per byte. */
const toText = (raw: Buffer) => raw.toString('latin1')
const toBytes = (raw: string) => Buffer.from(raw, 'latin1')

interface Row {
  id: number
  ts: string
  device: string
  raw: Buffer
}

function toFrame({ id, ts, device, raw }: Row): FrameRow {
  return { id, ts, device, raw: toText(raw) }
}

const ROWS = 'SELECT f.id, f.ts, d.uid AS device, f.raw FROM frames f JOIN devices d ON d.id = f.device'

function readSettings(json: string): Record<string, string> {
  const settings: unknown = JSON.parse(json)
  return settings && typeof settings === 'object' ? (settings as Record<string, string>) : {}
}

/** Checks an open database against the spec and returns its flight. Throws RpdError if it doesn't conform. */
function check(db: Database.Database, name: string): FlightMeta {
  if (db.pragma('application_id', { simple: true }) !== RPD_APPLICATION_ID) {
    throw new RpdError(`${name} is not a flight recording`)
  }
  const version = db.pragma('user_version', { simple: true }) as number
  if (version > RPD_FORMAT_VERSION) throw new RpdError(`${name} needs a newer version of the app`)
  if (version < RPD_FORMAT_VERSION) throw new RpdError(`${name} is too old for this version of the app`)

  let flight: Omit<FlightMeta, 'devices' | 'rocket'> | undefined
  let rocket: RocketRef | undefined
  let devices: Device[]
  try {
    flight = db
      .prepare('SELECT name, notes, started_at AS startedAt, ended_at AS endedAt, location FROM flight WHERE id = 1')
      .get() as typeof flight
    rocket = db.prepare('SELECT uid AS id, name FROM rocket WHERE id = 1').get() as typeof rocket
    devices = (db.prepare('SELECT uid AS id, name, driver, settings FROM devices ORDER BY devices.id').all() as (Omit<Device, 'settings'> & { settings: string })[])
      .map(d => ({ ...d, settings: readSettings(d.settings) }))
  } catch {
    throw new RpdError(`${name} is damaged`)
  }
  if (!flight || !rocket || devices.length === 0) throw new RpdError(`${name} is damaged`)
  if (devices.some(d => !driverById(d.driver))) throw new RpdError(`${name} needs a newer version of the app`)
  return { ...flight, rocket, devices }
}

/** Runs `fn` on a read-only connection, turning SQLite failures into readable errors. */
function withReadOnly<T>(file: string, fn: (db: Database.Database, name: string) => T): T {
  const name = basename(file)
  let db: Database.Database
  try {
    db = new Database(file, { readonly: true, fileMustExist: true })
  } catch (err) {
    throw new RpdError(`Couldn't open ${name}`)
  }
  try {
    return fn(db, name)
  } catch (err) {
    if (err instanceof RpdError) throw err
    const code = (err as { code?: string }).code
    if (code === 'SQLITE_NOTADB') throw new RpdError(`${name} is not a flight recording`)
    if (code?.startsWith('SQLITE_')) throw new RpdError(`${name} is damaged`)
    throw err
  } finally {
    db.close()
  }
}

/** Reads a whole recording. Throws RpdError if the file isn't one. */
export function readRpd(file: string): RpdContents {
  return withReadOnly(file, (db, name) => {
    const flight = check(db, name)
    const rows = (db.prepare(`${ROWS} ORDER BY f.id`).all() as Row[]).map(toFrame)
    const drivers = new Map<string, Driver>(flight.devices.map(d => [d.id, driverById(d.driver)!]))
    // Whatever its kind says: a driver may have learnt to read something it couldn't when it was recorded.
    const frames = rows.flatMap(row => {
      const packet = drivers.get(row.device)?.read(row.raw)
      return packet ? [{ ...row, packet }] : []
    })
    return { flight, frames }
  })
}

/** One recording, open for writing while its flight is recorded. */
export class RpdWriter {
  private readonly insertStmt: Database.Statement<unknown[]>
  private readonly recentStmt: Database.Statement<unknown[]>
  /** Each device's row in this file. */
  private readonly deviceRows: Map<string, number>

  private constructor(private readonly db: Database.Database) {
    this.insertStmt = db.prepare('INSERT INTO frames (device, ts, kind, raw) VALUES (?, ?, ?, ?)')
    this.recentStmt = db.prepare(`${ROWS} WHERE f.device = ? AND f.kind = 'packet' ORDER BY f.id DESC LIMIT ?`)
    const rows = db.prepare('SELECT id, uid FROM devices').all() as { id: number; uid: string }[]
    this.deviceRows = new Map(rows.map(r => [r.uid, r.id]))
  }

  /** Creates a new recording. Fails if `file` already exists. */
  static create(file: string, flight: FlightMeta): RpdWriter {
    closeSync(openSync(file, 'wx')) // claim the name; never overwrite a recording
    const db = new Database(file)
    try {
      db.pragma(`application_id = ${RPD_APPLICATION_ID}`)
      db.pragma(`user_version = ${RPD_FORMAT_VERSION}`)
      RpdWriter.startRecording(db)
      db.transaction(() => {
        db.exec(SCHEMA)
        db.prepare('INSERT INTO flight (id, name, notes, started_at, ended_at, location) VALUES (1, ?, ?, ?, ?, ?)').run(
          flight.name,
          flight.notes,
          flight.startedAt,
          flight.endedAt,
          flight.location,
        )
        db.prepare('INSERT INTO rocket (id, uid, name) VALUES (1, ?, ?)').run(flight.rocket.id, flight.rocket.name)
        const addDevice = db.prepare('INSERT INTO devices (uid, name, driver, settings) VALUES (?, ?, ?, ?)')
        for (const d of flight.devices) addDevice.run(d.id, d.name, d.driver, JSON.stringify(d.settings))
      })()
    } catch (err) {
      db.close()
      throw err
    }
    return new RpdWriter(db)
  }

  /** Re-opens a recording to add to it. Checks it first, so other files are never changed. */
  static resume(file: string): RpdWriter {
    withReadOnly(file, check)
    const db = new Database(file, { fileMustExist: true })
    RpdWriter.startRecording(db)
    return new RpdWriter(db)
  }

  /**
   * WAL while recording, with every frame flushed to the disk itself as it is saved, so
   * losing power loses none. SQLite's default in WAL is to leave the newest to the system
   * for a while, and macOS needs `fullfsync` to empty the disk's own cache too. It takes
   * about 4 ms a frame on a MacBook.
   */
  private static startRecording(db: Database.Database): void {
    db.pragma('journal_mode = WAL')
    db.pragma('synchronous = FULL')
    db.pragma('fullfsync = ON')
  }

  flight(): FlightMeta {
    return check(this.db, 'recording')
  }

  /** Adds a device to the flight, or updates its name and settings if it is already part of it. */
  putDevice({ id, name, driver, settings }: Device): void {
    this.db
      .prepare('INSERT INTO devices (uid, name, driver, settings) VALUES (?, ?, ?, ?) ON CONFLICT (uid) DO UPDATE SET name = excluded.name, settings = excluded.settings')
      .run(id, name, driver, JSON.stringify(settings))
    const row = this.db.prepare('SELECT id FROM devices WHERE uid = ?').get(id) as { id: number }
    this.deviceRows.set(id, row.id)
  }

  /** Saves a message. Throws if it can't be. */
  insert(device: string, ts: string, kind: StreamEvent['kind'], raw: string): FrameRow {
    const row = this.deviceRows.get(device)
    if (row === undefined) throw new Error('this flight has no such device')
    const { lastInsertRowid } = this.insertStmt.run(row, ts, kind, toBytes(raw))
    return { id: Number(lastInsertRowid), ts, device, raw }
  }

  /** The most recent packets, up to `limit` from each device, newest first. */
  recent(limit: number): FrameRow[] {
    return [...this.deviceRows.values()]
      .flatMap(row => (this.recentStmt.all(row, limit) as Row[]).map(toFrame))
      .sort((a, b) => b.id - a.id)
  }

  /** How many packets it holds. */
  count(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM frames WHERE kind = 'packet'").get() as { n: number }).n
  }

  /**
   * Records the end time and closes the file as a finished recording: back in
   * rollback-journal mode, so it is one self-contained file that opens
   * read-only anywhere.
   */
  finish(endedAt: string): void {
    try {
      this.db.prepare('UPDATE flight SET ended_at = ? WHERE id = 1').run(endedAt)
      this.db.pragma('journal_mode = DELETE')
    } finally {
      this.db.close()
    }
  }

  /** Closes without finishing: the recording stays unfinished, to be resumed. */
  close(): void {
    this.db.close()
  }
}
