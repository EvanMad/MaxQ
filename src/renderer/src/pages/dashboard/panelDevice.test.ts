import { describe, expect, it, vi } from 'vitest'
import { withDevices } from '@/state/telemetry'

// The map panel pulls in MapLibre, which needs a browser; these tests only need the panel specs.
vi.mock('@/components/TrackMap', () => ({ TrackMap: () => null }))

const { panelSource } = await import('./panelDevice')
const { PANEL_TYPES, panelConfig, panelOptions, panelType } = await import('./panels')
const { driverById } = await import('@shared/drivers')
type Kind = keyof typeof PANEL_TYPES

const device = (id: string, driver: string) => ({ id, name: id.toUpperCase(), driver, settings: {} })
const data = (...list: ReturnType<typeof device>[]) => withDevices(list).map(d => ({ ...d, color: '' }))
const rep = device('rep', 'reperix')
const flu = device('flu', 'fluctus')

/** What the panel shows, in brief. All the devices are in the flight unless `inFlight` says. */
function source(kind: Kind, devices: ReturnType<typeof data>, set?: string, config = {}, inFlight = devices.map(d => d.device.id)) {
  const s = panelSource({ kind, config: panelConfig(kind, config), device: set }, devices, new Set(inFlight))
  if ('problem' in s) return s.problem
  return 'choose' in s ? { choose: s.choose.map(d => d.device.id) } : s.show.map(d => d.device.id)
}

describe('panelSource', () => {
  it('shows the only device when not set to one, as layouts made before devices are', () => {
    for (const kind of Object.keys(PANEL_TYPES) as Kind[]) if (kind !== 'pyros') expect(source(kind, data(rep))).toEqual(['rep'])
  })

  it('asks when it could be either, but not when only one can fill it', () => {
    expect(source('stage', data(rep, flu))).toEqual({ choose: ['rep', 'flu'] })
    expect(source('roll', data(rep, flu))).toEqual(['rep'])
    expect(source('pyros', data(rep, flu))).toEqual(['flu'])
    expect(source('value', data(rep, flu), undefined, { field: 'sats' })).toEqual(['rep'])
  })

  it('shows every device that sends it on maps, charts and altitudes', () => {
    expect(source('altitude', data(rep, flu))).toEqual(['rep', 'flu'])
    expect(source('map', data(rep, flu))).toEqual(['rep', 'flu'])
    expect(source('chart', data(rep, flu), undefined, { field: 'altitude' })).toEqual(['rep', 'flu'])
    expect(source('chart', data(rep, flu), undefined, { field: 'fluctus.pyroA' })).toEqual(['flu'])
    expect(source('map', data(rep, flu), 'flu')).toEqual(['flu'])
  })

  it('shows two of the same type each in its own panel', () => {
    const two = data(rep, device('rep2', 'reperix'))
    expect([source('altitude', two, 'rep'), source('altitude', two, 'rep2')]).toEqual([['rep'], ['rep2']])
    expect(source('altitude', two, undefined, {}, ['rep2'])).toEqual(['rep2'])
  })

  it('is as if never set to one when its device is removed from the rocket', () => {
    expect(source('pyros', data(rep, flu), 'removed')).toEqual(['flu'])
    expect(source('stage', data(rep, flu), 'removed')).toEqual({ choose: ['rep', 'flu'] })
  })

  it("never shows another device's data in place of a missing one", () => {
    expect(source('altitude', data(rep, flu), 'flu', {}, ['rep'])).toBe('FLU isn’t in this flight')
    expect(source('roll', data(rep, flu), 'flu')).toBe('Not sent by FLU')
    expect(source('roll', data(flu))).toBe('Not sent by FLU')
    expect(source('map', [])).toBe('No devices')
  })
})

describe('panelOptions', () => {
  it('offers only values the device sends', () => {
    const fields = (id: string) => panelOptions('value', [driverById(id)!])[0].choices.map(c => c.value)
    expect(fields('reperix')).toEqual(driverById('reperix')!.channels.map(c => c.key))
    expect(fields('fluctus')).toContain('fluctus.pyroA')
    expect(fields('fluctus')).not.toContain('speed')
  })
  it('has a default that every flight computer can show', () => {
    for (const kind of ['chart', 'value'] as const)
      for (const id of ['reperix', 'fluctus']) expect(panelType(kind).supports(driverById(id)!, panelConfig(kind, {}))).toBe(true)
  })
})
