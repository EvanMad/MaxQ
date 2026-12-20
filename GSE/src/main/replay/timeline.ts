import { REPLAY_MAX_GAP_MS, type FrameRow } from '@shared/ipc'
import { PAYLOAD_MIN_BYTES } from '@shared/packet'

/**
 * Turning recorded frames into something playable. Pure functions, no file
 * access, so they can be tested.
 */

export const MAX_GAP_MS = REPLAY_MAX_GAP_MS

const DAY_MS = 86_400_000
const TS_RE = /^(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)$/
const HEX_RE = /^[0-9a-fA-F]+$/

/** `HH:MM:SS.mmm` to milliseconds since midnight; null if it is not that shape. */
export function timeOfDayMs(ts: string): number | null {
  const m = TS_RE.exec(ts.trim())
  if (!m) return null
  return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000
}

/**
 * When each frame plays, in ms from the first. Timestamps carry no date, so a
 * clock that goes backwards is taken as passing midnight. Gaps are capped at
 * MAX_GAP_MS; frames with unreadable timestamps play straight after the one before.
 */
export function playbackOffsets(frames: readonly Pick<FrameRow, 'ts'>[]): number[] {
  const offsets: number[] = []
  let elapsed = 0
  let prev: number | null = null
  for (const f of frames) {
    const t = timeOfDayMs(f.ts)
    if (t !== null && prev !== null) {
      let gap = t - prev
      if (gap < 0) gap += DAY_MS
      elapsed += Math.min(gap, MAX_GAP_MS)
    }
    if (t !== null) prev = t
    offsets.push(elapsed)
  }
  return offsets
}

/** True if the hex is a whole number of bytes and long enough to decode. */
export function isPlayableHex(hex: string): boolean {
  return hex.length >= PAYLOAD_MIN_BYTES * 2 && hex.length % 2 === 0 && HEX_RE.test(hex)
}

/** Parses CSV text (RFC 4180: quoted fields may hold commas, quotes and newlines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row) }
  return rows.filter(r => r.length > 1 || r[0] !== '')
}

function optionalInt(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null
  const n = Number(value)
  return Number.isInteger(n) ? n : null
}

/**
 * Frames from a CSV written by export_csv.py, or any CSV with `ts` and
 * `raw_hex` columns (`rssi`, `snr` and `id` are optional).
 */
export function framesFromCsv(text: string): FrameRow[] {
  const [header, ...rows] = parseCsv(text)
  const col = (name: string) => header?.indexOf(name) ?? -1
  const ts = col('ts'), hex = col('raw_hex'), rssi = col('rssi'), snr = col('snr'), id = col('id')
  if (ts === -1 || hex === -1) throw new Error('The CSV needs "ts" and "raw_hex" columns, as export_csv.py writes')

  return rows.flatMap((r, i) => {
    const rawHex = (r[hex] ?? '').trim()
    if (!isPlayableHex(rawHex)) return []
    return [{
      id: (id !== -1 ? optionalInt(r[id]) : null) ?? i + 1,
      ts: (r[ts] ?? '').trim(),
      raw_hex: rawHex,
      rssi: rssi !== -1 ? optionalInt(r[rssi]) : null,
      snr: snr !== -1 ? optionalInt(r[snr]) : null,
    }]
  })
}
