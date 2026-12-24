import Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIRST_DEVICE, FIRST_ROCKET } from '@shared/device'
import type { FlightState } from '@shared/ipc'
import { RecordingLibrary } from '../replay/library'
import { loadRecording } from '../replay/recording'
import { KeepAwake } from './keepAwake'
import { RpdWriter } from '../rpd/format'
import { FLIGHT_STATE_INTERVAL_MS, FlightService, UnsavedError, flightFileName, validateNewFlight } from './FlightService'

const HEX = '2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000'
const PACKET = { kind: 'packet', raw: `RB${HEX}|Grssi-60/Gsnr7` } as const
const AT = new Date(2026, 5, 19, 13, 48, 5) // local time

describe('flightFileName', () => {
  it('is dated, timed and readable', () => {
    expect(flightFileName('Test launch #2', AT)).toBe('2026-06-19_1348_test-launch-2.rpd')
  })
  it('copes with accents, symbols and long or empty names', () => {
    expect(flightFileName('Kirkcudbright — Été', AT)).toBe('2026-06-19_1348_kirkcudbright-ete.rpd')
    expect(flightFileName('🚀🚀', AT)).toBe('2026-06-19_1348_flight.rpd')
    expect(flightFileName('x'.repeat(80), AT)).toBe(`2026-06-19_1348_${'x'.repeat(40)}.rpd`)
  })
})

describe('validateNewFlight', () => {
  it('trims and accepts a name with optional notes', () => {
    expect(validateNewFlight({ name: '  Flight 1 ' })).toEqual({ name: 'Flight 1', location: '', notes: '' })
    expect(validateNewFlight({ name: 'F', location: ' Leeds ', notes: ' motor: H128 ' })).toEqual({ name: 'F', location: 'Leeds', notes: 'motor: H128' })
  })
  it('rejects bad input', () => {
    expect(() => validateNewFlight({ name: '   ' })).toThrow(/name/)
    expect(() => validateNewFlight(null)).toThrow(/name/)
    expect(() => validateNewFlight({ name: 'x'.repeat(101) })).toThrow(/100/)
    expect(() => validateNewFlight({ name: 'ok', notes: 5 })).toThrow(/notes/)
    expect(() => validateNewFlight({ name: 'ok', location: 'x'.repeat(101) })).toThrow(/location/)
  })
})

describe('KeepAwake', () => {
  it('holds one block for as long as it is on', () => {
    const calls: string[] = []
    const awake = new KeepAwake({ start: type => (calls.push(type), 0), stop: id => (calls.push(`stop ${id}`), true) })
    for (const on of [false, true, true, false, false]) awake.set(on)
    expect(calls).toEqual(['prevent-display-sleep', 'stop 0'])
  })
})

describe('FlightService', () => {
  let dir: string
  let states: FlightState[]
  let service: FlightService

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gse-flight-'))
    states = []
    service = new FlightService({ dir, onChange: s => states.push(s), now: () => AT })
  })
  afterEach(() => {
    service.close()
    vi.useRealTimers()
    rmSync(dir, { recursive: true, force: true })
  })

  it('hands back a packet it cannot save, in its place among those it can', () => {
    service.start({ name: 'Full disk', location: '', notes: '' }, FIRST_ROCKET, [FIRST_DEVICE])
    const failed = (event: { kind: 'packet' | 'status'; raw: string }) => {
      try {
        return void service.record('reperix', '13:48:06.000', event)
      } catch (err) {
        return err as UnsavedError
      }
    }
    const before = service.record('reperix', '13:48:05.000', PACKET)!
    const insert = vi.spyOn(RpdWriter.prototype, 'insert').mockImplementation(() => {
      throw new Error('database or disk is full')
    })
    const [first, second] = [failed(PACKET)!, failed(PACKET)!]
    expect(first).toBeInstanceOf(UnsavedError)
    expect(first).toMatchObject({ message: 'database or disk is full', frame: { ts: '13:48:06.000', device: 'reperix', raw: PACKET.raw } })
    expect(failed({ kind: 'status', raw: 'GstartOk262' })?.frame).toBeNull()
    insert.mockRestore()
    const after = service.record('reperix', '13:48:07.000', PACKET)!
    const ids = [before.id, first.frame!.id, second.frame!.id, after.id]
    expect(ids).toEqual([...ids].sort((a, b) => a - b))
    expect(new Set(ids).size).toBe(4)
    expect(service.active?.frames).toBe(2) // only those saved
  })

  it('records nothing without a flight', () => {
    expect(service.active).toBeNull()
    expect(service.record('reperix', '13:48:05.000', PACKET)).toBeNull()
    expect(service.recent(10)).toEqual([])
    expect(readdirSync(dir)).toEqual([])
  })

  it('creates a flight database, records into it, and ends it', () => {
    const flight = service.start({ name: 'Test launch', location: ' Leeds ', notes: 'Pad 3' }, FIRST_ROCKET, [FIRST_DEVICE])
    expect(flight).toMatchObject({
      file: '2026-06-19_1348_test-launch.rpd',
      name: 'Test launch',
      notes: 'Pad 3',
      location: 'Leeds',
      rocket: { id: 'reperix', name: 'My rocket' },
      startedAt: AT.toISOString(),
      endedAt: null,
      frames: 0,
    })
    expect(states.at(-1)?.active?.name).toBe('Test launch')

    const row = service.record('reperix', '13:48:05.000', PACKET)
    service.record('reperix', '13:48:05.500', PACKET)
    expect(row).toMatchObject({ id: 1, ts: '13:48:05.000', device: 'reperix', raw: PACKET.raw })
    expect(service.recent(1)[0].id).toBe(2)
    expect(service.active?.frames).toBe(2)

    service.end()
    expect(service.active).toBeNull()
    expect(states.at(-1)).toEqual({ active: null })

    // One self-contained file: no WAL side files, readable read-only by anything.
    expect(readdirSync(dir)).toEqual([flight.file])

    // The file is a normal recording: frames table plus the flight row.
    const db = new Database(join(dir, flight.file), { readonly: true })
    expect(db.pragma('journal_mode', { simple: true })).toBe('delete')
    expect(db.prepare('SELECT COUNT(*) AS n FROM frames').get()).toEqual({ n: 2 })
    expect(db.prepare('SELECT name, notes, started_at, ended_at FROM flight').get()).toEqual({
      name: 'Test launch',
      notes: 'Pad 3',
      started_at: AT.toISOString(),
      ended_at: AT.toISOString(),
    })
    db.close()
  })

  it('needs a device', () => {
    expect(() => service.start({ name: 'A', location: '', notes: '' }, FIRST_ROCKET, [])).toThrow(/No devices/)
    expect(readdirSync(dir)).toEqual([])
  })

  it('only one flight at a time, and never overwrites a file', () => {
    service.start({ name: 'A', location: '', notes: '' }, FIRST_ROCKET, [FIRST_DEVICE])
    expect(() => service.start({ name: 'B', location: '', notes: '' }, FIRST_ROCKET, [FIRST_DEVICE])).toThrow(/already/)
    service.end()
    expect(service.start({ name: 'A', location: '', notes: '' }, FIRST_ROCKET, [FIRST_DEVICE]).file).toBe('2026-06-19_1348_a-2.rpd')
  })

  it('reports the frame count at most once a second while recording', () => {
    vi.useFakeTimers()
    service.start({ name: 'Count', location: '', notes: '' }, FIRST_ROCKET, [FIRST_DEVICE])
    const before = states.length
    for (let i = 0; i < 5; i++) service.record('reperix', '13:48:05.000', PACKET)
    expect(states.length).toBe(before)
    vi.advanceTimersByTime(FLIGHT_STATE_INTERVAL_MS)
    expect(states.length).toBe(before + 1)
    expect(states.at(-1)?.active?.frames).toBe(5)
  })

  it('resumes a flight that was not ended, but not an ended one or another recording', () => {
    const { file } = service.start({ name: 'Interrupted', location: '', notes: '' }, FIRST_ROCKET, [FIRST_DEVICE])
    service.record('reperix', '13:48:05.000', PACKET)
    service.close() // app stopped mid-flight
    expect(service.active).toBeNull()

    const resumed = service.resume(join(dir, file))
    expect(resumed).toMatchObject({ name: 'Interrupted', frames: 1, endedAt: null })
    service.record('reperix', '13:48:06.000', PACKET)
    expect(service.active?.frames).toBe(2)
    service.end()
    expect(() => service.resume(join(dir, file))).toThrow(/already ended/)

    // An older packets database is refused, and left exactly as it was.
    const old = join(dir, 'packets.rpd')
    const db = new Database(old)
    db.exec('CREATE TABLE frames (id INTEGER PRIMARY KEY, ts TEXT, raw_hex TEXT, rssi INTEGER, snr INTEGER)')
    db.close()
    expect(() => service.resume(old)).toThrow(/not a flight recording/)
    const after = new Database(old, { readonly: true })
    expect(after.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toEqual([{ name: 'frames' }])
    after.close()
  })

  it('a finished flight replays under its own name and lists with its details', async () => {
    const { file } = service.start({ name: 'Replay me', location: '', notes: 'windy' }, FIRST_ROCKET, [FIRST_DEVICE])
    service.record('reperix', '13:48:05.000', PACKET)
    service.record('reperix', '13:48:06.000', PACKET)

    const library = new RecordingLibrary(dir, () => [service.activePath])
    expect(await library.list()).toEqual([]) // still recording: hidden
    expect(library.pathOf(file)).toBeNull()

    service.end()
    const listed = (await library.list()).find(r => r.file === file)
    expect(listed).toMatchObject({
      flight: { name: 'Replay me', notes: 'windy', endedAt: AT.toISOString() },
      summary: { frames: 2, durationMs: 1000 },
    })
    expect(loadRecording(join(dir, file))).toMatchObject({ name: 'Replay me', offsets: [0, 1000] })
  })

  it('lists an empty flight with its details but nothing to play', async () => {
    const { file } = service.start({ name: 'Scrubbed', location: '', notes: '' }, FIRST_ROCKET, [FIRST_DEVICE])
    service.end()
    const [listed] = await new RecordingLibrary(dir).list()
    expect(listed).toMatchObject({ file, summary: null, error: 'No frames', flight: { name: 'Scrubbed' } })
  })
})
