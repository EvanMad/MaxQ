import Database from 'better-sqlite3'
import { mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIRST_DEVICE, type Device } from '@shared/device'
import type { FlightMeta } from '@shared/ipc'
import { RPD_APPLICATION_ID, RPD_FORMAT_VERSION, RpdError, RpdWriter, readRpd, readRpdFlight } from './format'

const HEX = '2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000'
const FLIGHT: FlightMeta = { name: 'Test', notes: 'n', startedAt: '2026-06-19T13:22:30.000Z', endedAt: null, location: '', rocket: null, devices: [FIRST_DEVICE] }
const RAW = `RB${HEX}|Grssi-60/Gsnr7`
const FLUCTUS: Device = { id: 'f1', name: 'Booster', driver: 'fluctus', settings: { band: '1', channel: '04' } }
const FLUCTUS_RAW = 'FB3E00070100BEDD01000000000000006C00AA89109CFF00650000000000000000000E53000000|Grssi-65/Gsnr6'

describe('.rpd format', () => {
  let dir: string
  const file = (name = 'f.rpd') => join(dir, name)
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gse-rpd-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('identifies itself in the SQLite header', () => {
    RpdWriter.create(file(), FLIGHT).close()
    const db = new Database(file(), { readonly: true })
    expect(db.pragma('application_id', { simple: true })).toBe(RPD_APPLICATION_ID)
    expect(db.pragma('user_version', { simple: true })).toBe(RPD_FORMAT_VERSION)
    db.close()
    // "RPD " at byte 68, as the spec says
    const header = Buffer.alloc(4)
    readSync(openSync(file(), 'r'), header, 0, 4, 68)
    expect(header.toString('ascii')).toBe('RPD ')
  })

  it('round-trips a flight, its rocket, devices and their frames', () => {
    const flight = { ...FLIGHT, location: 'Kirkcudbright', rocket: { id: 'r1', name: 'G2B2' }, devices: [FIRST_DEVICE, FLUCTUS] }
    const w = RpdWriter.create(file(), flight)
    expect(w.insert('reperix', '13:22:33.958', 'packet', RAW)).toEqual({ id: 1, ts: '13:22:33.958', device: 'reperix', raw: RAW })
    w.insert('f1', '13:22:34.100', 'status', 'Gstartok123') // kept in the file, skipped by readers
    w.insert('f1', '13:22:34.500', 'packet', FLUCTUS_RAW)
    expect(() => w.insert('nope', '13:22:35.000', 'packet', RAW)).toThrow(/no such device/)
    expect(w.count()).toBe(2)
    expect(w.recent(5).map(f => f.id)).toEqual([3, 1])
    w.finish('2026-06-19T13:54:37.179Z')

    const read = readRpd(file())
    expect(read.flight).toEqual({ ...flight, endedAt: '2026-06-19T13:54:37.179Z' })
    expect(read.frames.map(f => [f.id, f.device, f.packet.values.rssi, f.packet.unitId])).toEqual([[1, 'reperix', -60, '547'], [3, 'f1', -65, '62']])
  })

  it('takes in a device mid-flight, and reads recent frames from each', () => {
    const w = RpdWriter.create(file(), FLIGHT)
    for (let i = 0; i < 5; i++) w.insert('reperix', `13:22:3${i}.000`, 'packet', RAW)
    w.putDevice(FLUCTUS)
    w.insert('f1', '13:22:40.000', 'packet', FLUCTUS_RAW)
    w.insert('reperix', '13:22:41.000', 'packet', RAW)
    w.putDevice({ ...FIRST_DEVICE, name: 'Nose' }) // renamed
    expect(w.recent(2).map(f => [f.id, f.device])).toEqual([[7, 'reperix'], [6, 'f1'], [5, 'reperix']])
    w.finish('2026-06-19T13:30:00.000Z')
    expect(readRpd(file()).flight.devices).toEqual([{ ...FIRST_DEVICE, name: 'Nose' }, FLUCTUS])
  })

  it('keeps every byte of what was received, whatever it is', () => {
    const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i))
    const w = RpdWriter.create(file(), FLIGHT)
    w.insert('reperix', '13:22:33.958', 'unread', bytes.toString('latin1'))
    w.finish('2026-06-19T13:30:00.000Z')
    const db = new Database(file(), { readonly: true })
    expect(db.prepare('SELECT kind, raw FROM frames').get()).toEqual({ kind: 'unread', raw: bytes })
    db.close()
  })

  it('reads a packet its driver has since learnt to read', () => {
    const w = RpdWriter.create(file(), FLIGHT)
    w.insert('reperix', '13:22:33.958', 'unread', RAW)
    w.finish('2026-06-19T13:30:00.000Z')
    expect(readRpd(file()).frames).toHaveLength(1)
  })

  describe('version 1', () => {
    /** As the app wrote them before devices. */
    function writeV1(name: string, endedAt: string | null) {
      const db = new Database(file(name))
      db.pragma(`application_id = ${RPD_APPLICATION_ID}`)
      db.pragma('user_version = 1')
      db.exec(`
        CREATE TABLE flight (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', started_at TEXT NOT NULL, ended_at TEXT);
        CREATE TABLE frames (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, raw_hex TEXT NOT NULL, rssi INTEGER, snr INTEGER)`)
      db.prepare('INSERT INTO flight VALUES (1, ?, ?, ?, ?)').run(FLIGHT.name, FLIGHT.notes, FLIGHT.startedAt, endedAt)
      const add = db.prepare('INSERT INTO frames (ts, raw_hex, rssi, snr) VALUES (?, ?, ?, ?)')
      add.run('13:22:33.958', HEX, -60, 7)
      for (const bad of ['NOTHEX', HEX + 'A', HEX.slice(0, 78)]) add.run('13:22:34.500', bad, null, null)
      add.run('13:22:35.000', HEX.toLowerCase(), null, -3)
      db.close()
    }

    it('is read as one Reperix, without changing the file', () => {
      writeV1('old.rpd', '2026-06-19T13:30:00.000Z')
      const before = readFileSync(file('old.rpd'))
      const { flight, frames } = readRpd(file('old.rpd'))
      expect(flight).toMatchObject({ location: '', rocket: null, devices: [FIRST_DEVICE] })
      expect(frames.map(f => [f.id, f.packet.payload, f.packet.values.rssi, f.packet.values.snr])).toEqual([
        [1, HEX, -60, 7],
        [5, HEX.toLowerCase(), null, -3],
      ])
      expect(readFileSync(file('old.rpd')).equals(before)).toBe(true)
    })

    it('stays version 1 when resumed', () => {
      writeV1('old.rpd', null)
      const w = RpdWriter.resume(file('old.rpd'))
      expect(w.insert('reperix', '13:23:00.000', 'packet', RAW)).toMatchObject({ id: 6, raw: RAW })
      expect(w.insert('reperix', '13:23:01.000', 'status', 'GstartOk262')).toBeNull()
      expect(() => w.putDevice(FLUCTUS)).toThrow(/older recording/)
      expect(w.recent(1)).toEqual([{ id: 6, ts: '13:23:00.000', device: 'reperix', raw: RAW }])
      w.finish('2026-06-19T13:30:00.000Z')
      const db = new Database(file('old.rpd'), { readonly: true })
      expect(db.pragma('user_version', { simple: true })).toBe(1)
      expect(db.prepare('SELECT ts, raw_hex, rssi, snr FROM frames WHERE id = 6').get()).toEqual({ ts: '13:23:00.000', raw_hex: HEX, rssi: -60, snr: 7 })
      db.close()
    })
  })

  it('records in WAL and finishes as one self-contained file', () => {
    const w = RpdWriter.create(file(), FLIGHT)
    w.insert('reperix', '13:22:33.958', 'packet', RAW)
    expect(readdirSync(dir).sort()).toEqual(['f.rpd', 'f.rpd-shm', 'f.rpd-wal'])
    w.finish('2026-06-19T13:30:00.000Z')
    expect(readdirSync(dir)).toEqual(['f.rpd'])
    const db = new Database(file(), { readonly: true })
    expect(db.pragma('journal_mode', { simple: true })).toBe('delete')
    db.close()
  })

  it('flushes every frame to the disk, new or resumed', () => {
    const pragma = (w: RpdWriter, name: string) => (w as unknown as { db: Database.Database }).db.pragma(name, { simple: true })
    const created = RpdWriter.create(file(), FLIGHT)
    created.insert('reperix', '13:22:33.958', 'packet', RAW)
    expect([pragma(created, 'synchronous'), pragma(created, 'fullfsync')]).toEqual([2, 1]) // 2 is FULL
    created.close()
    const resumed = RpdWriter.resume(file())
    resumed.insert('reperix', '13:22:34.958', 'packet', RAW)
    expect([pragma(resumed, 'synchronous'), pragma(resumed, 'fullfsync')]).toEqual([2, 1])
    resumed.close()
  })

  it('never overwrites an existing file', () => {
    writeFileSync(file(), 'precious')
    expect(() => RpdWriter.create(file(), FLIGHT)).toThrow(/EEXIST/)
  })

  it('refuses files that are not recordings, with a reason', () => {
    writeFileSync(file('text.rpd'), 'hello, I am not SQLite')
    expect(() => readRpd(file('text.rpd'))).toThrow(new RpdError('text.rpd is not a flight recording'))

    // An old packets database: SQLite with a frames table, but no identity.
    const old = new Database(file('old.rpd'))
    old.exec('CREATE TABLE frames (id INTEGER PRIMARY KEY, ts TEXT, raw_hex TEXT, rssi INTEGER, snr INTEGER)')
    old.close()
    expect(() => readRpd(file('old.rpd'))).toThrow(/old.rpd is not a flight recording/)
    expect(() => RpdWriter.resume(file('old.rpd'))).toThrow(/not a flight recording/)
    const after = new Database(file('old.rpd'), { readonly: true })
    expect(after.pragma('journal_mode', { simple: true })).toBe('delete') // left untouched
    after.close()

    expect(() => readRpd(file('missing.rpd'))).toThrow(/Couldn't open missing.rpd/)
  })

  it('refuses newer versions and damaged files', () => {
    RpdWriter.create(file('new.rpd'), FLIGHT).close()
    let db = new Database(file('new.rpd'))
    db.pragma(`user_version = ${RPD_FORMAT_VERSION + 1}`)
    db.close()
    expect(() => readRpdFlight(file('new.rpd'))).toThrow(/new.rpd needs a newer version of the app/)

    RpdWriter.create(file('bad.rpd'), FLIGHT).close()
    db = new Database(file('bad.rpd'))
    db.exec('DELETE FROM flight')
    db.close()
    expect(() => readRpd(file('bad.rpd'))).toThrow(/bad.rpd is damaged/)
  })

  it('refuses a recording with a flight computer it has no driver for', () => {
    RpdWriter.create(file(), { ...FLIGHT, devices: [FIRST_DEVICE, { ...FLUCTUS, driver: 'from-the-future' }] }).close()
    expect(() => readRpd(file())).toThrow(/needs a newer version of the app/)
  })

  it('enforces the one-row flight table', () => {
    RpdWriter.create(file(), FLIGHT).close()
    const db = new Database(file())
    expect(() => db.prepare("INSERT INTO flight (id, name, started_at) VALUES (2, 'x', 'y')").run()).toThrow(/CHECK/)
    db.close()
  })
})
