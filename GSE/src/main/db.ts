import Database from 'better-sqlite3'
import type { FrameRow } from '@shared/ipc'

/** Persistent log of every received frame. The Python export scripts read the same file. */
export class FrameStore {
  private readonly db: Database.Database
  private readonly insertStmt: Database.Statement<[string, string, number | null, number | null]>
  private readonly recentStmt: Database.Statement<[number], FrameRow>

  constructor(file: string) {
    this.db = new Database(file)
    // WAL lets the export scripts read while the app is writing.
    this.db.pragma('journal_mode = WAL')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS frames (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        ts      TEXT    NOT NULL,
        raw_hex TEXT    NOT NULL,
        rssi    INTEGER,
        snr     INTEGER
      )
    `)
    this.insertStmt = this.db.prepare('INSERT INTO frames (ts, raw_hex, rssi, snr) VALUES (?, ?, ?, ?)')
    this.recentStmt = this.db.prepare('SELECT id, ts, raw_hex, rssi, snr FROM frames ORDER BY id DESC LIMIT ?')
  }

  insert(ts: string, rawHex: string, rssi: number | null, snr: number | null): FrameRow {
    const { lastInsertRowid } = this.insertStmt.run(ts, rawHex, rssi, snr)
    return { id: Number(lastInsertRowid), ts, raw_hex: rawHex, rssi, snr }
  }

  /** The most recent `limit` frames, newest first. */
  recent(limit: number): FrameRow[] {
    return this.recentStmt.all(limit)
  }

  close(): void {
    this.db.close()
  }
}
