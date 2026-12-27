import { describe, expect, it } from 'vitest'
import type { Device } from '@shared/device'
import { REPERIX, ROCKET } from '@shared/fixtures'
import { driverById } from '@shared/drivers'
import type { FlightMeta } from '@shared/ipc'
import { recordingToCsv } from './csv'
import type { RecordedFrame } from './format'

/** A payload with GPS latitude 58.6766 at offset 10, altitude 2015 at 18 and message text from offset 40. */
function payload(message = ''): string {
  const b = Buffer.alloc(40 + message.length)
  b.writeInt32LE(58_676_600, 10)
  b.writeInt32LE(2015, 18)
  b.write(message, 40, 'ascii')
  return b.toString('hex').toUpperCase()
}

const FLIGHT: FlightMeta = { name: 'F', notes: '', startedAt: '2026-06-19T23:59:58.000Z', endedAt: null, location: '', rocket: ROCKET, devices: [REPERIX] }
const row = (id: number, ts: string, message = '', rssi: number | null = -60): RecordedFrame => {
  const raw = `RB${payload(message)}|${rssi === null ? '' : `Grssi${rssi}`}/Gsnr7`
  return { id, ts, device: 'reperix', raw, packet: driverById('reperix')!.read(raw)! }
}

describe('recordingToCsv', () => {
  const csv = recordingToCsv(FLIGHT, REPERIX, [row(1, '23:59:59.000'), row(2, '00:00:00.500', 'say "hi", ok', null)])
  const [header, first, second, end] = csv.split('\r\n')
  const cols = (line: string) => Object.fromEntries(header.split(',').map((h, i) => [h, line.split(',')[i]]))

  it('has a fixed header and CRLF lines', () => {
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

  it("gives each device its own columns, on the recording's clock", () => {
    const other: Device = { id: 'f1', name: 'Booster', driver: 'fluctus', settings: {} }
    const raw = 'FB3E00070100BEDD01000000000000006C00AA89109CFF00650000000000000000000E53000000|Grssi-65/Gsnr6'
    const frames = [row(1, '23:59:59.000'), { id: 2, ts: '00:00:01.000', device: 'f1', raw, packet: driverById('fluctus')!.read(raw)! }]
    const [header, only, end] = recordingToCsv(FLIGHT, other, frames).split('\r\n')
    expect(header).toContain(',flightTime,pyroA,')
    expect(only.startsWith('1,2026-06-20T00:00:01.000Z,2,-65,6,62,263,')).toBe(true)
    expect(end).toBe('')
  })
})
