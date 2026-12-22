import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIRST_DEVICE, FIRST_ROCKET, rocketOf } from '@shared/device'
import { RocketStore, sanitizeDevices, sanitizeRockets } from './RocketStore'

let dir: string
let path: string
let old: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'rockets-'))
  path = join(dir, 'rockets.json')
  old = join(dir, 'devices.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const BOOSTER = { id: 'f1', name: 'Booster', driver: 'fluctus', settings: { band: '1', channel: '04' }, port: '/dev/a', usb: '1:2:A', baud: 9600 }

const ROCKET = { id: 'r1', name: 'G2B2', devices: [BOOSTER] }
const open = () => new RocketStore(path, old)

describe('RocketStore', () => {
  it('starts empty, or with the devices set up before there were rockets', () => {
    expect(open()).toMatchObject({ isNew: true, rockets: [] })
    writeFileSync(old, JSON.stringify({ version: 1, devices: [{ ...BOOSTER, enabled: false }] }))
    expect(open()).toMatchObject({ isNew: true, rockets: [{ id: FIRST_ROCKET.id, name: 'My rocket', devices: [BOOSTER] }] })
    expect(readdirSync(dir)).toEqual(['devices.json'])
  })

  it('reads back what it saved', () => {
    const first = open()
    first.save([ROCKET])
    expect(first.isNew).toBe(false)
    const store = open()
    expect(store.isNew).toBe(false)
    expect(store.rockets).toEqual([ROCKET])
    store.save([])
    expect(open()).toMatchObject({ isNew: false, rockets: [] })
  })

  it('never changes what kind of device an id stands for', () => {
    const store = open()
    store.save([ROCKET])
    expect(() => store.save([{ ...ROCKET, devices: [{ ...BOOSTER, driver: 'reperix' }] }])).toThrow(/can't change type/)
    expect(open().rockets).toEqual([ROCKET])
  })

  it('sets a damaged file aside', () => {
    writeFileSync(path, '{oops')
    expect(open()).toMatchObject({ isNew: true, rockets: [] })
    const [aside] = readdirSync(dir)
    expect(aside).toMatch(/^rockets\.json\.damaged-/)
    expect(readFileSync(join(dir, aside), 'utf8')).toBe('{oops')
  })
})

describe('sanitizeRockets', () => {
  it('drops what it cannot use, and lets two rockets have the same radio', () => {
    const rockets = sanitizeRockets([ROCKET, { ...ROCKET }, { ...ROCKET, id: 'r2', name: ' ' }, { name: 'x' }, null])
    expect(rockets).toEqual([ROCKET, { ...ROCKET, id: 'r2', name: 'Rocket' }])
  })
})

describe('rocketOf', () => {
  const rockets = [ROCKET, FIRST_ROCKET]
  it('goes by the rocket recorded or, without one, by its device', () => {
    expect(rocketOf({ rocket: { id: 'r1', name: 'Old name' }, devices: [FIRST_DEVICE] }, rockets)).toBe(ROCKET)
    expect(rocketOf({ rocket: { id: 'else', name: 'G2B2' }, devices: [BOOSTER] }, rockets)).toBeNull()
    expect(rocketOf({ rocket: null, devices: [FIRST_DEVICE] }, rockets)).toBe(FIRST_ROCKET)
    expect(rocketOf({ rocket: null, devices: [FIRST_DEVICE] }, [ROCKET])).toBeNull()
  })
})

describe('sanitizeDevices', () => {
  it('drops what it cannot use and fills in the rest', () => {
    const [d, ...rest] = sanitizeDevices([{ id: 'a', driver: 'fluctus', settings: { band: 'x' }, baud: -1 }, { id: 'a', driver: 'reperix' }, { id: 'b', driver: '?' }, null])
    expect(rest).toEqual([])
    expect(d).toMatchObject({ name: 'Fluctus', port: '', usb: null, baud: 115200 })
    expect(Object.keys(d.settings)).toEqual(['band', 'channel'])
  })

  it("doesn't trust a serial number two radios share", () => {
    expect(sanitizeDevices([BOOSTER, { ...BOOSTER, id: 'f2' }]).map(d => d.usb)).toEqual([null, null])
  })
})
