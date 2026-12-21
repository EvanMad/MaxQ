import type { FlightMeta, FrameRow } from '@shared/ipc'
import { PACKET_FIELDS, PEAK_KEYS, decodePayload, hexToBytes } from '@shared/packet'
import { receivedAtTimes } from '../replay/timeline'

/**
 * A recording as CSV, for analysis in a spreadsheet or script. An export, not
 * a recording format: the app doesn't read it back. One row per frame:
 *
 *   frame        1, 2, 3… in the order received
 *   received_at  UTC receive time, ISO 8601
 *   t_s          seconds since the first frame
 *   rssi, snr    radio link quality at the ground station (dBm, dB)
 *   uid … sysstate   decoded payload fields, in src/shared/packet.ts units
 *   maxAltitude, maxSpeed, maxAccel   the tracker's own maximums; each packet carries one, the others are blank
 *   message      other text sent in place of a maximum
 *   raw_hex      the payload as received
 */
export const CSV_COLUMNS = [
  'frame',
  'received_at',
  't_s',
  'rssi',
  'snr',
  ...PACKET_FIELDS.map(f => f.key),
  ...PEAK_KEYS,
  'message',
  'raw_hex',
] as const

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
    const packet = decodePayload(hexToBytes(f.raw_hex))
    const at = times[i]
    const t = at !== null && origin !== null ? (Date.parse(at) - origin) / 1000 : null
    lines.push(
      [
        i + 1,
        at,
        t,
        f.rssi,
        f.snr,
        ...PACKET_FIELDS.map(field => packet[field.key]),
        ...PEAK_KEYS.map(k => packet[k]),
        packet.message,
        f.raw_hex,
      ]
        .map(cell)
        .join(','),
    )
  })
  return lines.join(NEWLINE) + NEWLINE
}
