import { describe, expect, it } from 'vitest'
import type { StreamEvent } from '../driver'
import { PacketSplitter, parsePacket } from './framing'

// The sample capture parser.py ships as DEMO_RAW.
const DEMO =
  'GstartOk262            ' +
  'RB2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000|Grssi-106/Gsnr-2          ' +
  'RB23020001005EBD060000000000000000000000000000000000007F006100010000A60F000041000053000000|Grssi-106/Gsnr-1          ' +
  'RB2302000100BDBF060000000000000000000000000000000000007F006100010000A60F000041000047620000|Grssi-106/Gsnr-2          ' +
  'RB230200010042C2060000000000000000000000000000000000007F006100010000A60F000041000041000000|Grssi-106/Gsnr-2          ' +
  'RB230200010042C2060000000000000000000000000000000000007F006100010000A60F000041000041000000|Grssi-106/Gsnr-2          '

const frames = (evs: StreamEvent[]) => evs.flatMap(e => (e.kind === 'packet' ? [parsePacket(e.raw)!] : []))
const unread = (evs: StreamEvent[]) => evs.flatMap(e => (e.kind === 'unread' ? [e.raw] : []))
const statuses = (evs: StreamEvent[]) => evs.flatMap(e => (e.kind === 'status' ? [e.token] : []))

/** Feeds `text` in pieces of the given sizes, cycling through them. */
function feed(text: string, sizes: number[]): StreamEvent[] {
  const d = new PacketSplitter()
  const out: StreamEvent[] = []
  for (let i = 0, k = 0; i < text.length; k++) {
    const n = sizes[k % sizes.length]
    out.push(...d.push(text.slice(i, i + n)))
    i += n
  }
  return out
}

describe('PacketSplitter', () => {
  it('emits every frame, including the last, without waiting for another', () => {
    const evs = new PacketSplitter().push(DEMO)
    expect(frames(evs)).toHaveLength(5)
    expect(frames(evs)[0]).toEqual({
      hex: '2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000',
      rssi: -106,
      snr: -2,
    })
    expect(frames(evs).map(f => f.snr)).toEqual([-2, -1, -2, -2, -2])
  })

  it('emits a frame as soon as its SNR is complete, and only once', () => {
    const line = `RB${'00'.repeat(40)}|Grssi-102/Gsnr-1`
    const d = new PacketSplitter()
    expect(frames(d.push(line))).toEqual([]) // the SNR may have more digits to come
    expect(frames(d.push('2'))).toEqual([])
    expect(frames(d.push('\n'))).toEqual([{ hex: '00'.repeat(40), rssi: -102, snr: -12 }])
    expect(frames(d.push('\n'))).toEqual([])
    expect(d.flush()).toEqual([])
    expect(frames(d.push(`${line}\n`))).toHaveLength(1)
  })

  it('flushes a frame with nothing after it, but not half a payload', () => {
    const d = new PacketSplitter()
    d.push(`RB${'00'.repeat(40)}|Grssi-102/Gsnr-12`)
    expect(frames(d.flush())).toEqual([{ hex: '00'.repeat(40), rssi: -102, snr: -12 }])
    expect(d.flush()).toEqual([])

    d.push(`RB${'00'.repeat(20)}`)
    expect(d.flush()).toEqual([])
    expect(frames(d.push(`${'00'.repeat(20)}|Grssi-1/Gsnr2\n`))).toHaveLength(1) // the rest still completes it
  })

  it.each([[1], [3], [7, 2, 13], [64], [4096]])('gives the same result however the stream is split (%j)', (...sizes) => {
    const evs = feed(DEMO, sizes)
    expect(frames(evs)).toEqual(frames(new PacketSplitter().push(DEMO)))
    expect(statuses(evs)).toEqual(['GstartOk262'])
  })

  it('emits each status token once, and only once it is complete', () => {
    const d = new PacketSplitter()
    expect(statuses(d.push('GstartO'))).toEqual([])
    expect(statuses(d.push('k262'))).toEqual([])
    expect(statuses(d.push('  '))).toEqual(['GstartOk262'])
    expect(statuses(d.push('   '))).toEqual([])
    expect(statuses(d.push('Gstop '))).toEqual(['Gstop'])
  })

  it('finds status tokens between frames', () => {
    const evs = new PacketSplitter().push(DEMO.replace('Gsnr-1          ', 'Gsnr-1  Gbusy  '))
    expect(statuses(evs)).toEqual(['GstartOk262', 'Gbusy'])
  })

  it('leaves RSSI and SNR null when the metadata is missing', () => {
    const hex = '00'.repeat(40)
    const [f] = frames(new PacketSplitter().push(`RB${hex}|garbage RB`))
    expect(f).toEqual({ hex, rssi: null, snr: null })
  })

  it('marks frames that are too short or have no separator as unread', () => {
    const evs = new PacketSplitter().push(`RB${'00'.repeat(39)}|Grssi-1/Gsnr-1 RB${'00'.repeat(40)} RB`)
    expect(frames(evs)).toEqual([])
    expect(unread(evs)).toEqual([`RB${'00'.repeat(39)}|Grssi-1/Gsnr-1`, `RB${'00'.repeat(40)}`])
  })

  it('strips non-hex characters and a trailing odd nibble', () => {
    const [f] = frames(new PacketSplitter().push(`RB${'ab'.repeat(40)} \r\nc|Grssi-1/Gsnr-2 RB`))
    expect(f).toMatchObject({ hex: 'ab'.repeat(40) })
  })

  it('keeps its buffer bounded when no frames arrive', () => {
    const d = new PacketSplitter()
    for (let i = 0; i < 100; i++) d.push('x'.repeat(10_000))
    expect((d as unknown as { buf: string }).buf.length).toBeLessThanOrEqual(65536)
  })
})
