import { describe, expect, it } from 'vitest'
import { fluctus, fluctusPosition } from '.'
import { hexToBytes } from '../../hex'
import { driverSettings } from '..'
import type { StreamEvent } from '../driver'
import { LineSplitter, parsePacket } from './framing'
import { decodePayload, flightStage } from './packet'

/** The worked example in Silicdyne's document, also steady-rs's test. */
const EXAMPLE = '3E00070100BEDD01000000000000006C00AA89109CFF00650000000000000000000E53000000'
const LINE = `FB${EXAMPLE}|Grssi-65/Gsnr6\n`

/** The example with some bytes replaced. */
function packet(changes: Record<number, number[]> = {}, extra: number[] = []) {
  const bytes = Uint8Array.from([...hexToBytes(EXAMPLE), ...extra])
  for (const [offset, values] of Object.entries(changes)) bytes.set(values, Number(offset))
  return decodePayload(bytes)
}

describe('decodePayload', () => {
  it("reads the document's example", () => {
    expect(packet()).toEqual({
      uid: 62, fw: 263, rx: 0, timeMPU: 122302, status: 0, altitude: 0, speedVert: 0, accel: 10.8, angle: 170,
      battVoltage: 4233, flightTime: -10, pyroA: 0, pyroB: 0, pyroC: 0, logFree: null,
      gpsLat: 0, gpsLng: 0, gpsState: 0, warnCode: 14,
      maxAltitude: null, maxSpeedVert: 0, maxAccel: null, userIn1: null, userIn2: null,
    })
  })

  it('reads signed 24-bit altitudes', () => {
    expect(packet({ 10: [0x04, 0x1e, 0x00] }).altitude).toBe(7684)
    expect(packet({ 10: [0x40, 0x0d, 0x03] }).altitude).toBe(200_000)
    expect(packet({ 10: [0xf4, 0xff, 0xff] }).altitude).toBe(-12)
  })

  it('reads falling as a negative vertical speed', () => {
    expect(packet({ 13: [0xe2, 0xff] }).speedVert).toBe(-30)
  })

  it('reads each pyro from its own two bits', () => {
    expect(packet({ 22: [0b00_01_11] })).toMatchObject({ pyroA: 3, pyroB: 1, pyroC: 0 })
    expect(packet({ 22: [0b11_00_01] })).toMatchObject({ pyroA: 1, pyroB: 0, pyroC: 3 })
  })

  it('reads whichever maximum the packet carries', () => {
    const none = { maxAltitude: null, maxSpeedVert: null, maxAccel: null }
    expect(packet({ 34: [0x41, 0x10, 0x27, 0x00] })).toMatchObject({ ...none, maxAltitude: 1000 })
    expect(packet({ 34: [0x47, 0x17, 0x08, 0x00] })).toMatchObject({ ...none, maxAccel: 207.1 })
    expect(packet({ 34: [0x00, 0x17, 0x08, 0x00] })).toMatchObject(none)
  })

  it('reads the user inputs only when they are sent', () => {
    expect(packet({}, [0xe8, 0x03, 0xd0, 0x07])).toMatchObject({ userIn1: 1000, userIn2: 2000 })
    expect(packet({}, [0xe8, 0x03])).toMatchObject({ userIn1: null, userIn2: null })
  })

  it('is armed from a stage that it reports', () => {
    expect(fluctus.arm).toMatchObject({ command: 'startf\n', from: flightStage(0) })
  })

  it('names the documented stages, and no others', () => {
    expect([0, 4, 6, 7].map(flightStage)).toEqual(['Idle', 'Ascent', 'Touchdown', 'Unknown (7)'])
  })
})

describe('fluctusPosition', () => {
  it('tells a fix from an estimate, and has no position at 0,0', () => {
    const at = (gpsState: number, gpsLat = 58.6) => fluctusPosition({ gpsLat, gpsLng: gpsLat && -4.9, gpsState })
    expect([0, 1, 2, 3, 4, 5].map(s => at(s)?.source)).toEqual(['estimated', 'estimated', 'gps', 'gps', 'gps', 'estimated'])
    expect(at(3, 0)).toBeNull()
  })
})

describe('LineSplitter', () => {
  const frame = { kind: 'packet', raw: LINE.trim() }
  const status = (raw: string, token = raw) => ({ kind: 'status', raw, token })
  const unread = (raw: string) => ({ kind: 'unread', raw })

  it.each([[1], [3], [7, 2, 13], [4096]])('gives the same result however the stream is split (%j)', (...sizes) => {
    const text = `Gstartok123\n${LINE}FCpong|Grssi-70/Gsnr5\r\n${LINE}`
    const splitter = new LineSplitter()
    const events: StreamEvent[] = []
    for (let i = 0, k = 0; i < text.length; i += sizes[k++ % sizes.length]) {
      events.push(...splitter.push(text.slice(i, i + sizes[k % sizes.length])))
    }
    expect(events).toEqual([status('Gstartok123'), frame, status('FCpong|Grssi-70/Gsnr5', 'pong'), frame])
  })

  it('is not misled by FB inside a payload', () => {
    // Four bytes longer, so an inner FB is followed by exactly a shorter payload.
    const hex = `0000FB${EXAMPLE}00`
    expect(parsePacket(`FB${hex}|Grssi-65/Gsnr6`)).toEqual({ hex, rssi: -65, snr: 6 })
  })

  it('finds a packet after noise, and keeps damaged ones as unread', () => {
    const noisy = `x\u0000?${LINE.trim()}`
    expect(new LineSplitter().push(`${noisy}\n`)).toEqual([{ kind: 'packet', raw: noisy }])
    expect(parsePacket(noisy)?.hex).toBe(EXAMPLE)
    const short = `FB${EXAMPLE.slice(0, 40)}|Grssi-65/Gsnr6`
    const notHex = `FB${EXAMPLE.replace('3E', 'ZZ')}|Grssi-1/Gsnr1`
    expect(new LineSplitter().push(`${short}\n${notHex}\n\n`)).toEqual([unread(short), unread(notHex)])
    expect(parsePacket(`FB${EXAMPLE}|Grssi-6`)).toEqual({ hex: EXAMPLE, rssi: null, snr: null })
  })

  it('flushes a packet with no line end, once, but nothing incomplete', () => {
    const s = new LineSplitter()
    s.push(LINE.trim())
    expect(s.flush()).toEqual([frame])
    expect(s.push('\n')).toEqual([])
    s.push(LINE.slice(0, 30))
    expect(s.flush()).toEqual([])
    expect(s.push(LINE.slice(30))).toEqual([frame])
  })

  it('keeps its buffer bounded when no lines end', () => {
    const s = new LineSplitter()
    for (let i = 0; i < 100; i++) s.push('x'.repeat(10_000))
    expect((s as unknown as { buf: string }).buf.length).toBeLessThanOrEqual(512)
  })
})

describe('the start command', () => {
  it('is as the document gives it', () => {
    expect(fluctus.startCommand({ band: '0', channel: '03' })).toBe('start003Fluctus\n')
    expect(fluctus.startCommand(driverSettings(fluctus, { channel: '99', other: 'x' }))).toBe('start100Fluctus\n')
  })
})
