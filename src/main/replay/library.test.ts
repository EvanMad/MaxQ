import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIRST_DEVICE } from '@shared/device'
import { reperix } from '@shared/drivers/reperix'
import { RpdWriter, type RecordedFrame } from '../rpd/format'
import { RecordingLibrary, isRecordingName, summarize } from './library'
import { SESSION_GAP_MS, playbackOffsets } from './timeline'

/** A 40-byte payload with the given altitude (offset 18) and GPS latitude (offset 10, degrees × 1e6). */
function payload(altitude: number, gpsLatMicro = 0): string {
  const b = Buffer.alloc(40)
  b.writeInt32LE(gpsLatMicro, 10)
  b.writeInt32LE(altitude, 18)
  return b.toString('hex').toUpperCase()
}

function frames(...rows: [ts: string, altitude: number, gpsLatMicro?: number][]): RecordedFrame[] {
  return rows.map(([ts, alt, lat], i) => {
    const raw = `RB${payload(alt, lat)}|`
    return { id: i + 1, ts, device: 'reperix', raw, packet: reperix.read(raw)! }
  })
}

/** Writes a finished `.rpd` recording holding `rows`. */
function recording(path: string, name: string, rows: RecordedFrame[], startedAt = '2026-06-19T10:00:00.000Z'): void {
  const w = RpdWriter.create(path, { name, notes: '', startedAt, endedAt: null, location: '', rocket: null, devices: [FIRST_DEVICE] })
  for (const r of rows) w.insert(r.device, r.ts, 'packet', r.raw)
  w.finish(startedAt)
}

describe('summarize', () => {
  it('reports length, time span, peak altitude and GPS coverage', () => {
    const f = frames(['13:48:00.000', 120], ['13:48:01.000', 12224, 58_676_600], ['13:48:02.500', 2015, 58_676_700])
    expect(summarize(f, playbackOffsets(f), [FIRST_DEVICE])).toEqual({
      frames: 3,
      durationMs: 2500,
      firstTime: '13:48:00.000',
      lastTime: '13:48:02.500',
      sessions: 1,
      peakAltitude: 12224,
      peakDevice: null,
      gpsFrames: 2,
    })
  })

  it('counts sessions split by long silences or a clock going backwards', () => {
    const gapMinutes = SESSION_GAP_MS / 60_000 + 1
    const f = frames(
      ['10:00:00.000', 0],
      ['10:00:01.000', 0],
      [`10:${String(gapMinutes).padStart(2, '0')}:02.000`, 0], // long silence
      ['09:00:00.000', 0], // another day
    )
    expect(summarize(f, playbackOffsets(f), [FIRST_DEVICE]).sessions).toBe(3)
  })

  it('handles negative altitudes and no frames', () => {
    const f = frames(['10:00:00.000', -12], ['10:00:01.000', -3])
    expect(summarize(f, playbackOffsets(f), [FIRST_DEVICE]).peakAltitude).toBe(-3)
    expect(summarize([], [], [FIRST_DEVICE])).toMatchObject({ frames: 0, sessions: 0, peakAltitude: null, firstTime: null })
  })

  it('names the device that reported the peak, if there were several', () => {
    const booster = { ...FIRST_DEVICE, id: 'b', name: 'Booster' }
    const f = frames(['10:00:00.000', 100, 0], ['10:00:01.000', 250, 0], ['10:00:02.000', 90, 0]).map((r, i) => (i === 1 ? { ...r, device: 'b' } : r))
    expect(summarize(f, playbackOffsets(f), [FIRST_DEVICE, booster])).toMatchObject({ peakAltitude: 250, peakDevice: 'Booster' })
  })
})

describe('isRecordingName', () => {
  it('accepts plain names of .rpd files only', () => {
    expect(isRecordingName('2026-06-19_1348_test-launch.rpd')).toBe(true)
    expect(isRecordingName('OLD.RPD')).toBe(true)
    expect(isRecordingName('packets.db')).toBe(false)
    expect(isRecordingName('export.csv')).toBe(false)
    expect(isRecordingName('flight.rpd-wal')).toBe(false)
    expect(isRecordingName('.hidden.rpd')).toBe(false)
    expect(isRecordingName('../elsewhere.rpd')).toBe(false)
    expect(isRecordingName('sub\\x.rpd')).toBe(false)
  })
})

describe('RecordingLibrary', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'gse-library-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('lists recordings with their flight and summary, explains bad ones, and skips other files', async () => {
    recording(join(dir, 'b.rpd'), 'Flight B', frames(['10:00:00.000', 50], ['10:00:01.000', 900]))
    recording(join(dir, 'empty.rpd'), 'Scrubbed', [])
    await writeFile(join(dir, 'a.rpd'), 'not a recording')
    await writeFile(join(dir, 'packets.db'), 'old log')
    await writeFile(join(dir, 'export.csv'), 'ts,raw_hex\n')
    recording(join(dir, 'live.rpd'), 'Live', [])

    const list = await new RecordingLibrary(dir, () => [join(dir, 'live.rpd')]).list()

    expect(list.map(r => r.file)).toEqual(['a.rpd', 'b.rpd', 'empty.rpd'])
    expect(list[0]).toMatchObject({ flight: null, summary: null, error: 'a.rpd is not a flight recording' })
    expect(list[1]).toMatchObject({ flight: { name: 'Flight B' }, error: null, summary: { frames: 2, peakAltitude: 900 } })
    expect(list[1].sizeBytes).toBeGreaterThan(0)
    expect(list[2]).toMatchObject({ flight: { name: 'Scrubbed' }, summary: null, error: 'No frames' })
  })

  it('re-reads a file only when it changes', async () => {
    const file = join(dir, 'grow.rpd')
    recording(file, 'One', frames(['10:00:00.000', 1]))
    const library = new RecordingLibrary(dir)
    const first = (await library.list())[0]
    expect((await library.list())[0]).toBe(first) // cached object

    await rm(file)
    recording(file, 'Two', frames(['10:00:00.000', 1], ['10:00:01.000', 2]))
    expect((await library.list())[0]).toMatchObject({ flight: { name: 'Two' }, summary: { frames: 2 } })
  })

  it('resolves only names it would list', () => {
    const library = new RecordingLibrary(dir, () => [join(dir, 'live.rpd'), null])
    expect(library.pathOf('flight.rpd')).toBe(join(dir, 'flight.rpd'))
    expect(library.pathOf('live.rpd')).toBeNull()
    expect(library.pathOf('packets.db')).toBeNull()
    expect(library.pathOf('../secret.rpd')).toBeNull()
    expect(library.pathOf('/etc/passwd')).toBeNull()
  })

  it('shows nothing for a missing folder', async () => {
    expect(await new RecordingLibrary(join(dir, 'nope')).list()).toEqual([])
  })
})
