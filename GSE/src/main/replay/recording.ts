import Database from 'better-sqlite3'
import { readFileSync } from 'fs'
import { basename, extname } from 'path'
import type { FrameRow } from '@shared/ipc'
import { framesFromCsv, isPlayableHex, playbackOffsets } from './timeline'

/** A recording ready to play. */
export interface Recording {
  name: string
  frames: FrameRow[]
  /** When each frame plays, in ms from the first. */
  offsets: number[]
}

/** Loads a packets database (`frames` table) or an exported CSV. Throws a readable error if it can't. */
export function loadRecording(file: string): Recording {
  const frames = extname(file).toLowerCase() === '.csv' ? framesFromCsv(readFileSync(file, 'utf8')) : framesFromDb(file)
  if (frames.length === 0) throw new Error(`${basename(file)} has no frames to play`)
  return { name: basename(file), frames, offsets: playbackOffsets(frames) }
}

function framesFromDb(file: string): FrameRow[] {
  let db: Database.Database
  try {
    db = new Database(file, { readonly: true, fileMustExist: true })
  } catch (err) {
    throw new Error(`Could not open ${basename(file)}: ${(err as Error).message}`)
  }
  try {
    const hasFrames = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'frames'").get()
    if (!hasFrames) throw new Error(`${basename(file)} is not a Reperix packets database (no frames table)`)
    const rows = db.prepare('SELECT id, ts, raw_hex, rssi, snr FROM frames ORDER BY id').all() as FrameRow[]
    return rows.filter(r => isPlayableHex(r.raw_hex))
  } finally {
    db.close()
  }
}
