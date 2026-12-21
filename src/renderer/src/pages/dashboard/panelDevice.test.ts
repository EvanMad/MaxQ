import { describe, expect, it, vi } from 'vitest'
import { withDevices } from '@/state/telemetry'

// The map panel pulls in MapLibre, which needs a browser; these tests only need the panel specs.
vi.mock('@/components/TrackMap', () => ({ TrackMap: () => null }))

const { deviceFor, panelSource } = await import('./panelDevice')
const { PANEL_TYPES, panelConfig, panelOptions, panelType } = await import('./panels')
const { driverById } = await import('@shared/drivers')
type Kind = keyof typeof PANEL_TYPES

const device = (id: string, driver: string) => ({ id, name: id.toUpperCase(), driver, settings: {} })
const data = (...list: ReturnType<typeof device>[]) => withDevices(list).map(d => ({ ...d, color: '' }))
const rep = device('rep', 'reperix')
const flu = device('flu', 'fluctus')

/** What the panel shows, in brief. */
function source(kind: Kind, devices: ReturnType<typeof data>, set?: string, config = {}) {
  const s = panelSource({ kind, config: panelConfig(kind, config), device: set }, devices, new Map([['gone', { ...device('gone', 'fluctus'), name: 'Old one' }]]))
  if ('problem' in s) return s.problem
  return 'choose' in s ? { choose: s.choose.map(d => d.device.id) } : s.show.map(d => d.device.id)
}

describe('panelSource', () => {
  it('shows the only device when not set to one, as layouts made before devices are', () => {
    for (const kind of Object.keys(PANEL_TYPES) as Kind[]) if (kind !== 'pyros') expect(source(kind, data(rep))).toEqual(['rep'])
  })

  it('asks when it could be either, but not when only one can fill it', () => {
    expect(source('altitude', data(rep, flu))).toEqual({ choose: ['rep', 'flu'] })
    expect(source('roll', data(rep, flu))).toEqual(['rep'])
    expect(source('pyros', data(rep, flu))).toEqual(['flu'])
    expect(source('value', data(rep, flu), undefined, { field: 'sats' })).toEqual(['rep'])
  })

  it('shows every device that sends it on maps and charts', () => {
    expect(source('map', data(rep, flu))).toEqual(['rep', 'flu'])
    expect(source('chart', data(rep, flu), undefined, { field: 'altitude' })).toEqual(['rep', 'flu'])
    expect(source('chart', data(rep, flu), undefined, { field: 'fluctus.pyroA' })).toEqual(['flu'])
    expect(source('map', data(rep, flu), 'flu')).toEqual(['flu'])
  })

  it("never shows another device's data in place of a missing one", () => {
    expect(source('altitude', data(rep), 'gone')).toBe('Old one isn’t in this flight')
    expect(source('map', data(rep, flu), 'unknown')).toBe('Device isn’t in this flight')
    expect(source('roll', data(rep, flu), 'flu')).toBe('Not sent by FLU')
    expect(source('roll', data(flu))).toBe('Not sent by FLU')
    expect(source('map', [])).toBe('No devices')
  })
})

describe('deviceFor', () => {
  const mine = device('mine', 'fluctus')
  const spare = device('spare', 'fluctus')
  const setUp = new Map([rep, mine, spare].map(d => [d.id, d]))
  const find = (panel: { device?: string; driver?: string }, ...flight: ReturnType<typeof device>[]) =>
    deviceFor(panel, data(...flight), setUp)?.device.id ?? null

  it("finds the same kind in a recording made with someone else's devices, and back again", () => {
    expect(find({ device: 'mine' }, rep, flu)).toBe('flu')
    expect(find({ device: 'flu', driver: 'fluctus' }, rep, mine)).toBe('mine')
  })
  it('never takes one device set up here for another', () => {
    expect(find({ device: 'mine', driver: 'fluctus' }, rep, spare)).toBeNull()
  })
  it("doesn't guess between two, or across kinds", () => {
    expect(find({ device: 'mine' }, flu, device('flu2', 'fluctus'))).toBeNull()
    expect(find({ device: 'mine' }, rep)).toBeNull()
    expect(find({ device: 'flu' }, rep, mine)).toBeNull() // kind not saved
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
