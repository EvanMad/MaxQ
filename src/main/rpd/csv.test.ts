import { describe, expect, it } from 'vitest'
import type { FlightMeta, FrameRow } from '@shared/ipc'
import { CSV_COLUMNS, recordingToCsv } from './csv'

/** A payload with GPS latitude 58.6766 at offset 10, altitude 2015 at 18 and message text from offset 40. */
function payload(message = ''): string {
  const b = Buffer.alloc(40 + message.length)
  b.writeInt32LE(58_676_600, 10)
  b.writeInt32LE(2015, 18)
  b.write(message, 40, 'ascii')
  return b.toString('hex').toUpperCase()
}

const FLIGHT: FlightMeta = { name: 'F', notes: '', startedAt: '2026-06-19T23:59:58.000Z', endedAt: null }
const row = (id: number, ts: string, message = '', rssi: number | null = -60): FrameRow => ({
  id, ts, raw_hex: payload(message), rssi, snr: 7,
})

describe('recordingToCsv', () => {
  const csv = recordingToCsv(FLIGHT, [row(1, '23:59:59.000'), row(2, '00:00:00.500', 'say "hi", ok', null)])
  const [header, first, second, end] = csv.split('\r\n')
  const cols = (line: string) => Object.fromEntries(header.split(',').map((h, i) => [h, line.split(',')[i]]))

  it('has a fixed header and CRLF lines', () => {
    expect(header).toBe(CSV_COLUMNS.join(','))
    expect(header.startsWith('frame,received_at,t_s,rssi,snr,uid,')).toBe(true)
    expect(header.endsWith(',message,raw_hex')).toBe(true)
    expect(end).toBe('')
  })

  it('writes full UTC times across midnight, and seconds from the first frame', () => {
    expect(cols(first)).toMatchObject({ frame: '1', received_at: '2026-06-19T23:59:59.000Z', t_s: '0', rssi: '-60' })
    expect(cols(second)).toMatchObject({ frame: '2', received_at: '2026-06-20T00:00:00.500Z', t_s: '1.5', rssi: '' })
  })

  it('writes decoded values without floating-point noise', () => {
    expect(cols(first)).toMatchObject({ gpsLat: '58.6766', altitude: '2015' })
  })

  it('quotes text that needs it', () => {
    expect(second).toContain(',"say ""hi"", ok",')
  })
})
