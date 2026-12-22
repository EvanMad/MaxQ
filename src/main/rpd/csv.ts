import type { Device } from '@shared/device'
import { driverById } from '@shared/drivers'
import type { FlightMeta } from '@shared/ipc'
import { receivedAtTimes } from '../replay/timeline'
import type { RecordedFrame } from './format'

/**
 * One device's packets as CSV, for analysis in a spreadsheet or script. An export,
 * not a recording format: the app doesn't read it back. One row per packet:
 *
 *   frame        1, 2, 3… in the order received
 *   received_at  UTC receive time, ISO 8601
 *   t_s          seconds since the recording's first packet, from any device
 *   rssi, snr    radio link quality at the ground station (dBm, dB)
 *   …            the packet's fields, as its driver lists them; blank when a packet doesn't carry one
 *   raw_hex      the payload as received
 */
const NEWLINE = '\r\n' // RFC 4180, and what spreadsheets expect

function cell(value: string | number | null): string {
  if (value === null) return ''
  if (typeof value === 'number') {
    // Scaled fields (GPS, acceleration) come out of floating point; trim the noise.
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(7)))
  }
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** `frames` is the whole recording, so that times agree between its devices' files. */
export function recordingToCsv(flight: FlightMeta, device: Device, frames: readonly RecordedFrame[]): string {
  const { csvFields } = driverById(device.driver)!
  const times = receivedAtTimes(flight.startedAt, frames)
  const firstMs = times.find(t => t !== null)
  const origin = firstMs ? Date.parse(firstMs) : null

  const lines = [['frame', 'received_at', 't_s', 'rssi', 'snr', ...csvFields, 'raw_hex'].join(',')]
  frames.forEach((f, i) => {
    if (f.device !== device.id) return
    const { values, fields, payload } = f.packet
    const at = times[i]
    const t = at !== null && origin !== null ? (Date.parse(at) - origin) / 1000 : null
    lines.push(
      [lines.length, at, t, values.rssi ?? null, values.snr ?? null, ...csvFields.map(key => fields[key] ?? null), payload]
        .map(cell)
        .join(','),
    )
  })
  return lines.join(NEWLINE) + NEWLINE
}
