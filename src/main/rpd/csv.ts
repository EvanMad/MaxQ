import { DEFAULT_DRIVER } from '@shared/drivers'
import { hexToBytes } from '@shared/hex'
import type { FlightMeta, FrameRow } from '@shared/ipc'
import { receivedAtTimes } from '../replay/timeline'

/**
 * A recording as CSV, for analysis in a spreadsheet or script. An export, not
 * a recording format: the app doesn't read it back. One row per frame:
 *
 *   frame        1, 2, 3… in the order received
 *   received_at  UTC receive time, ISO 8601
 *   t_s          seconds since the first frame
 *   rssi, snr    radio link quality at the ground station (dBm, dB)
 *   …            the packet's fields, as its driver lists them; blank when a packet doesn't carry one
 *   raw_hex      the payload as received
 */
export const CSV_COLUMNS = [
  'frame',
  'received_at',
  't_s',
  'rssi',
  'snr',
  ...DEFAULT_DRIVER.csvFields,
  'raw_hex',
]

const NEWLINE = '\r\n' // RFC 4180, and what spreadsheets expect

function cell(value: string | number | null): string {
  if (value === null) return ''
  if (typeof value === 'number') {
    // Scaled fields (GPS, acceleration) come out of floating point; trim the noise.
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(7)))
  }
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export function recordingToCsv(flight: FlightMeta, frames: readonly FrameRow[]): string {
  const times = receivedAtTimes(flight.startedAt, frames)
  const firstMs = times.find(t => t !== null)
  const origin = firstMs ? Date.parse(firstMs) : null

  const lines = [CSV_COLUMNS.join(',')]
  frames.forEach((f, i) => {
    const { fields } = DEFAULT_DRIVER.decode(hexToBytes(f.raw_hex))
    const at = times[i]
    const t = at !== null && origin !== null ? (Date.parse(at) - origin) / 1000 : null
    lines.push(
      [
        i + 1,
        at,
        t,
        f.rssi,
        f.snr,
        ...DEFAULT_DRIVER.csvFields.map(key => fields[key] ?? null),
        f.raw_hex,
      ]
        .map(cell)
        .join(','),
    )
  })
  return lines.join(NEWLINE) + NEWLINE
}
