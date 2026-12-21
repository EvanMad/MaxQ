import Database from 'better-sqlite3'
import { mkdtempSync, openSync, readSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FlightMeta } from '@shared/ipc'
import { RPD_APPLICATION_ID, RPD_FORMAT_VERSION, RpdError, RpdWriter, readRpd, readRpdFlight } from './format'

const HEX = '2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000'
const FLIGHT: FlightMeta = { name: 'Test', notes: 'n', startedAt: '2026-06-19T13:22:30.000Z', endedAt: null }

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

  it('round-trips a flight and its frames', () => {
    const w = RpdWriter.create(file(), FLIGHT)
    w.insert('13:22:33.958', HEX, -60, 7)
    w.insert('13:22:34.500', 'NOTHEX', null, null) // kept in the file, skipped by readers
    w.insert('13:22:35.000', HEX, null, null)
    w.finish('2026-06-19T13:54:37.179Z')

    const { flight, frames } = readRpd(file())
    expect(flight).toEqual({ ...FLIGHT, endedAt: '2026-06-19T13:54:37.179Z' })
    expect(frames.map(f => [f.id, f.ts, f.rssi])).toEqual([
      [1, '13:22:33.958', -60],
      [3, '13:22:35.000', null],
    ])
  })

  it('records in WAL and finishes as one self-contained file', () => {
    const w = RpdWriter.create(file(), FLIGHT)
    w.insert('13:22:33.958', HEX, null, null)
    expect(readdirSync(dir).sort()).toEqual(['f.rpd', 'f.rpd-shm', 'f.rpd-wal'])
    w.finish('2026-06-19T13:30:00.000Z')
    expect(readdirSync(dir)).toEqual(['f.rpd'])
    const db = new Database(file(), { readonly: true })
    expect(db.pragma('journal_mode', { simple: true })).toBe('delete')
    db.close()
  })

  it('never overwrites an existing file', () => {
    writeFileSync(file(), 'precious')
    expect(() => RpdWriter.create(file(), FLIGHT)).toThrow(/EEXIST/)
  })

  it('refuses files that are not recordings, with a reason', () => {
    writeFileSync(file('text.rpd'), 'hello, I am not SQLite')
    expect(() => readRpd(file('text.rpd'))).toThrow(new RpdError('text.rpd is not a Reperix recording'))

    // An old packets database: SQLite with a frames table, but no identity.
    const old = new Database(file('old.rpd'))
    old.exec('CREATE TABLE frames (id INTEGER PRIMARY KEY, ts TEXT, raw_hex TEXT, rssi INTEGER, snr INTEGER)')
    old.close()
    expect(() => readRpd(file('old.rpd'))).toThrow(/old.rpd is not a Reperix recording/)
    expect(() => RpdWriter.resume(file('old.rpd'))).toThrow(/not a Reperix recording/)
    const after = new Database(file('old.rpd'), { readonly: true })
    expect(after.pragma('journal_mode', { simple: true })).toBe('delete') // left untouched
    after.close()

    expect(() => readRpd(file('missing.rpd'))).toThrow(/Could not open missing.rpd/)
  })

  it('refuses newer versions and damaged files', () => {
    RpdWriter.create(file('new.rpd'), FLIGHT).close()
    let db = new Database(file('new.rpd'))
    db.pragma(`user_version = ${RPD_FORMAT_VERSION + 1}`)
    db.close()
    expect(() => readRpdFlight(file('new.rpd'))).toThrow(/newer version of this app \(format 2\)/)

    RpdWriter.create(file('bad.rpd'), FLIGHT).close()
    db = new Database(file('bad.rpd'))
    db.exec('DELETE FROM flight')
    db.close()
    expect(() => readRpd(file('bad.rpd'))).toThrow(/bad.rpd is damaged: it has no flight details/)
  })

  it('enforces the one-row flight table', () => {
    RpdWriter.create(file(), FLIGHT).close()
    const db = new Database(file())
    expect(() => db.prepare("INSERT INTO flight (id, name, started_at) VALUES (2, 'x', 'y')").run()).toThrow(/CHECK/)
    db.close()
  })
})
