import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIRST_DEVICE } from '@shared/device'
import { DeviceStore, sanitizeDevices } from './DeviceStore'

let dir: string
let path: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'devices-'))
  path = join(dir, 'devices.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const BOOSTER = { id: 'f1', name: 'Booster', driver: 'fluctus', settings: { band: '1', channel: '04' }, enabled: true, port: '/dev/a', usb: '1:2:A', baud: 9600 }

describe('DeviceStore', () => {
  it('starts with the one device older recordings and layouts are from', () => {
    const store = new DeviceStore(path)
    expect(store.isNew).toBe(true)
    expect(store.devices).toMatchObject([{ ...FIRST_DEVICE, enabled: true, port: '' }])
    expect(readdirSync(dir)).toEqual([])
  })

  it('reads back what it saved', () => {
    const first = new DeviceStore(path)
    first.save([BOOSTER])
    expect(first.isNew).toBe(false)
    const store = new DeviceStore(path)
    expect(store.isNew).toBe(false)
    expect(store.devices).toEqual([BOOSTER])
    store.save([])
    expect(new DeviceStore(path).devices).toEqual([])
  })

  it('never changes what kind of device an id stands for', () => {
    const store = new DeviceStore(path)
    store.save([BOOSTER])
    expect(() => store.save([{ ...BOOSTER, driver: 'reperix' }])).toThrow(/can't change type/)
    expect(new DeviceStore(path).devices).toEqual([BOOSTER])
  })

  it('sets a damaged file aside', () => {
    writeFileSync(path, '{oops')
    expect(new DeviceStore(path).devices).toMatchObject([FIRST_DEVICE])
    const [aside] = readdirSync(dir)
    expect(aside).toMatch(/^devices\.json\.damaged-/)
    expect(readFileSync(join(dir, aside), 'utf8')).toBe('{oops')
  })
})

describe('sanitizeDevices', () => {
  it('drops what it cannot use and fills in the rest', () => {
    const [d, ...rest] = sanitizeDevices([{ id: 'a', driver: 'fluctus', settings: { band: 'x' }, baud: -1 }, { id: 'a', driver: 'reperix' }, { id: 'b', driver: '?' }, null])
    expect(rest).toEqual([])
    expect(d).toMatchObject({ name: 'Fluctus', enabled: true, port: '', usb: null, baud: 115200 })
    expect(Object.keys(d.settings)).toEqual(['band', 'channel'])
  })

  it("doesn't trust a serial number two radios share", () => {
    expect(sanitizeDevices([BOOSTER, { ...BOOSTER, id: 'f2' }]).map(d => d.usb)).toEqual([null, null])
  })
})
