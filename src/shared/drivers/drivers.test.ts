import { describe, expect, it } from 'vitest'
import { DRIVERS } from '.'
import { standard, type StandardKey } from './channels'

/** One message from each. */
const SAMPLES: Record<string, string> = {
  reperix: 'RB2302000100DCBA060000000000000000000000000000000000007F006100010000A80F000041000041000000|Grssi-65/Gsnr6',
  fluctus: 'FB3E00070100BEDD01000000000000006C00AA89109CFF00650000000000000000000E53000000|Grssi-65/Gsnr6',
  telemetrum: 'TELEM 223d2c238b0a03c6ff4c810100d6082d01ed07d600680c0d0406047b27882476000285c1',
}

/** How strongly each was received. */
const SIGNAL: Record<string, object> = {
  reperix: { rssi: -65, snr: 6 },
  fluctus: { rssi: -65, snr: 6 },
  telemetrum: { rssi: -73 },
}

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

  it.each(DRIVERS.map(d => [d.id, d] as const))('%s: reads its own packets and nothing else', (id, driver) => {
    const packet = driver.read(SAMPLES[id])!
    const known = new Set(driver.channels.map(c => c.key))
    expect(Object.keys(packet.values).filter(k => !known.has(k))).toEqual([])
    expect(Object.keys(packet.fields)).toEqual(expect.arrayContaining([...driver.csvFields]))
    expect(packet.values).toMatchObject(SIGNAL[id])
    const labels = driver.details(packet).map(([label]) => label)
    expect(new Set(labels).size).toBe(labels.length)

    for (const other of Object.keys(SAMPLES)) if (other !== id) expect(driver.read(SAMPLES[other])).toBeNull()
    for (const text of ['', 'GstartOk262', SAMPLES[id].slice(0, 40)]) expect(driver.read(text)).toBeNull()
  })

  it.each(DRIVERS.map(d => [d.id, d] as const))('%s: gives back everything it was sent', (id, driver) => {
    const splitter = driver.createSplitter()
    const sent = `noise ${SAMPLES[id]}\nGstop\n${SAMPLES[id].slice(0, 30)}\n${SAMPLES[id]}\n\u00ff\u0000half a mess`
    const events = [...sent].flatMap(c => splitter.push(c))
    events.push(...splitter.close())
    expect(events.filter(e => e.kind === 'packet').map(e => driver.read(e.raw)?.payload)).toEqual(Array(2).fill(driver.read(SAMPLES[id])!.payload))
    const visible = (s: string) => [...s.replace(/\s/g, '')].sort().join('')
    expect(visible(events.map(e => e.raw).join(''))).toBe(visible(sent))
  })
})
