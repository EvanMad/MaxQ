import { describe, expect, it } from 'vitest'
import { DRIVERS } from '.'
import { standard, type StandardKey } from './channels'

describe('every driver', () => {
  it('has its own id', () => {
    expect(new Set(DRIVERS.map(d => d.id)).size).toBe(DRIVERS.length)
  })

  it.each(DRIVERS.map(d => [d.id, d] as const))('%s: channels are standard ones, or marked as its own', (id, driver) => {
    const keys = driver.channels.map(c => c.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const c of driver.channels) {
      if (c.key.startsWith(`${id}.`)) continue
      expect(c).toMatchObject({ ...standard(c.key as StandardKey) }) // same label, unit and digits everywhere
    }
  })

  it.each(DRIVERS.map(d => [d.id, d] as const))('%s: decodes the shortest payload it accepts', (_id, driver) => {
    const packet = driver.decode(new Uint8Array(driver.minPayloadBytes))
    const known = new Set(driver.channels.map(c => c.key))
    expect(Object.keys(packet.values).filter(k => !known.has(k))).toEqual([])
    expect(Object.keys(packet.fields)).toEqual(expect.arrayContaining([...driver.csvFields]))
    const labels = driver.details(packet).map(([label]) => label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(() => driver.decode(new Uint8Array(driver.minPayloadBytes - 1))).toThrow(/too short/)
  })
})
