import Database from 'better-sqlite3'
import { closeSync, openSync } from 'fs'
import { basename } from 'path'
import type { FlightMeta, FrameRow } from '@shared/ipc'
import { isPlayableHex } from '../replay/timeline'

/**
 * The `.rpd` recording format, version 1: one flight in one SQLite file.
 * docs/rpd-format.md is the specification; this module is the only code that
 * reads or writes the file, and checks what it reads against that spec.
 */

/** SQLite `application_id`: the ASCII bytes "RPD " (0x52 0x50 0x44 0x20). Marks a file as a Reperix recording. */
export const RPD_APPLICATION_ID = 0x52504420
/** SQLite `user_version`: the format version written, and the newest this app reads. */
export const RPD_FORMAT_VERSION = 1

const SCHEMA_V1 = `
  CREATE TABLE IF NOT EXISTS flight (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    name       TEXT NOT NULL CHECK (length(name) > 0),
    notes      TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    ended_at   TEXT
  );
  CREATE TABLE IF NOT EXISTS frames (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    ts      TEXT    NOT NULL,
    raw_hex TEXT    NOT NULL,
    rssi    INTEGER,
    snr     INTEGER
  );
`

/** A file that isn't a readable recording. The message says why, in words for the user. */
export class RpdError extends Error {}

export interface RpdContents {
  flight: FlightMeta
  /** Frames in the order received, leaving out any whose payload isn't decodable hex. */
  frames: FrameRow[]
}

interface FlightRow {
  name: string
  notes: string
  started_at: string
  ended_at: string | null
}

/** Checks an open database against the spec and returns its flight. Throws RpdError if it doesn't conform. */
function check(db: Database.Database, name: string): FlightMeta {
  if (db.pragma('application_id', { simple: true }) !== RPD_APPLICATION_ID) {
    throw new RpdError(`${name} is not a Reperix recording`)
  }
  const version = db.pragma('user_version', { simple: true }) as number
  if (version > RPD_FORMAT_VERSION) {
    throw new RpdError(`${name} was made by a newer version of this app (format ${version}); update the app to open it`)
  }
  if (version < 1) throw new RpdError(`${name} is damaged: it has no format version`)

  let row: FlightRow | undefined
  try {
    row = db.prepare('SELECT name, notes, started_at, ended_at FROM flight WHERE id = 1').get() as FlightRow | undefined
  } catch {
    row = undefined
  }
  if (!row) throw new RpdError(`${name} is damaged: it has no flight details`)
  return { name: row.name, notes: row.notes, startedAt: row.started_at, endedAt: row.ended_at }
}

/** Runs `fn` on a read-only connection, turning SQLite failures into readable errors. */
function withReadOnly<T>(file: string, fn: (db: Database.Database, name: string) => T): T {
  const name = basename(file)
  let db: Database.Database
  try {
    db = new Database(file, { readonly: true, fileMustExist: true })
  } catch (err) {
    throw new RpdError(`Could not open ${name}: ${(err as Error).message}`)
  }
  try {
    return fn(db, name)
  } catch (err) {
    if (err instanceof RpdError) throw err
    const code = (err as { code?: string }).code
    if (code === 'SQLITE_NOTADB') throw new RpdError(`${name} is not a Reperix recording`)
    if (code?.startsWith('SQLITE_')) throw new RpdError(`${name} is damaged: ${(err as Error).message}`)
    throw err
  } finally {
    db.close()
  }
}

/** Reads a whole recording. Throws RpdError if the file isn't one. */
export function readRpd(file: string): RpdContents {
  return withReadOnly(file, (db, name) => {
    const flight = check(db, name)
    const rows = db.prepare('SELECT id, ts, raw_hex, rssi, snr FROM frames ORDER BY id').all() as FrameRow[]
    return { flight, frames: rows.filter(r => isPlayableHex(r.raw_hex)) }
  })
}

/** Reads just the flight details. Throws RpdError if the file isn't a recording. */
export function readRpdFlight(file: string): FlightMeta {
  return withReadOnly(file, check)
}

/** One recording, open for writing while its flight is recorded. */
export class RpdWriter {
  private readonly insertStmt: Database.Statement<[string, string, number | null, number | null]>
  private readonly recentStmt: Database.Statement<[number], FrameRow>

  private constructor(private readonly db: Database.Database) {
    this.insertStmt = db.prepare('INSERT INTO frames (ts, raw_hex, rssi, snr) VALUES (?, ?, ?, ?)')
    this.recentStmt = db.prepare('SELECT id, ts, raw_hex, rssi, snr FROM frames ORDER BY id DESC LIMIT ?')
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
        db.exec(SCHEMA_V1)
        db.prepare('INSERT INTO flight (id, name, notes, started_at, ended_at) VALUES (1, ?, ?, ?, ?)').run(
          flight.name,
          flight.notes,
          flight.startedAt,
          flight.endedAt,
        )
      })()
    } catch (err) {
      db.close()
      throw err
    }
    return new RpdWriter(db)
  }

  /** Re-opens a recording to add to it. Checks it first, so other files are never changed. */
  static resume(file: string): RpdWriter {
    readRpdFlight(file)
    const db = new Database(file, { fileMustExist: true })
    RpdWriter.startRecording(db)
    return new RpdWriter(db)
  }

  /** WAL while recording: every frame is on disk as soon as it is saved. */
  private static startRecording(db: Database.Database): void {
    db.pragma('journal_mode = WAL')
  }

  flight(): FlightMeta {
    return check(this.db, 'recording')
  }

  insert(ts: string, rawHex: string, rssi: number | null, snr: number | null): FrameRow {
    const { lastInsertRowid } = this.insertStmt.run(ts, rawHex, rssi, snr)
    return { id: Number(lastInsertRowid), ts, raw_hex: rawHex, rssi, snr }
  }

  /** The most recent `limit` frames, newest first. */
  recent(limit: number): FrameRow[] {
    return this.recentStmt.all(limit)
  }

  count(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM frames').get() as { n: number }).n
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
