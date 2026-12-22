import { describe, expect, it, vi } from 'vitest'
import type { Device } from '@shared/device'

// The map panel pulls in MapLibre, which needs a browser; these tests only need the panel specs.
vi.mock('@/components/TrackMap', () => ({ TrackMap: () => null }))

const { copyPages, sanitizePages, sanitizePanels, starterPages, cleanName } = await import('./pageData')
const { overlaps } = await import('./layout')
const { panelType } = await import('./panels')
const { driverById } = await import('@shared/drivers')

const panel = (o: object) => ({ id: 'a', kind: 'chart', x: 0, y: 0, w: 6, h: 5, config: { field: 'snr', window: '60' }, ...o })

describe('sanitizePanels', () => {
  it('keeps a valid panel as it was', () => {
    expect(sanitizePanels([panel({})])).toEqual([panel({})])
  })

  it('drops unknown kinds and panels without a position', () => {
    expect(sanitizePanels([panel({ kind: 'teleporter' }), panel({ x: 'left' }), 'junk', null])).toEqual([])
    expect(sanitizePanels({ not: 'a list' })).toEqual([])
  })

  it('fixes sizes, options and overlaps', () => {
    const out = sanitizePanels([
      panel({ id: 'a', w: 99, h: 1, config: { field: 'nope', window: '60', extra: 'x' } }),
      panel({ id: 'b', x: 2, y: 1 }),
    ])
    expect(out[0]).toMatchObject({ x: 0, w: 12, h: 3, config: { field: 'rssi', window: '60' } })
    expect(out[0].config).not.toHaveProperty('extra')
    expect(overlaps(out[0], out[1])).toBe(false)
  })

  it("keeps the panel's device", () => {
    expect(sanitizePanels([panel({ device: 'f1', driver: 'fluctus' })])).toEqual([panel({ device: 'f1' })])
    expect(sanitizePanels([panel({ device: 7 })])[0]).not.toHaveProperty('device')
  })

  it('replaces duplicate ids, and every id when asked', () => {
    const dup = sanitizePanels([panel({ id: 'a' }), panel({ id: 'a', y: 9 })])
    expect(dup[0].id).toBe('a')
    expect(dup[1].id).not.toBe('a')
    expect(sanitizePanels([panel({ id: 'a' })], { freshIds: true })[0].id).not.toBe('a')
  })
})

describe('sanitizePages', () => {
  it('is null for something that is not a list', () => {
    expect(sanitizePages(undefined)).toBeNull()
    expect(sanitizePages({})).toBeNull()
  })

  it('fills in a missing name and icon', () => {
    const [page] = sanitizePages([{ id: 'p', name: '   ', icon: 'unicorn', panels: [panel({})] }])!
    expect(page).toMatchObject({ id: 'p', name: 'Untitled', icon: 'dashboard' })
    expect(page.panels).toHaveLength(1)
  })

  it('gives pages from before there were rockets to the first, and imported ones to the rocket asked for', () => {
    const file = [{ id: 'p' }, { id: 'q', rocket: 'r1' }]
    expect(sanitizePages(file)!.map(p => p.rocket)).toEqual(['reperix', 'r1'])
    expect(sanitizePages(file, { rocket: 'r2' })!.map(p => p.rocket)).toEqual(['r2', 'r2'])
  })

  it('gives imported pages new ids, so importing twice never clashes', () => {
    const file = [{ id: 'p', name: 'Recovery', icon: 'map', panels: [panel({})] }]
    const a = sanitizePages(file, { freshIds: true })!
    const b = sanitizePages(file, { freshIds: true })!
    expect(a[0].id).not.toBe(b[0].id)
    expect(a[0].id).not.toBe('p')
    expect(a[0].panels[0].id).not.toBe(b[0].panels[0].id)
  })
})

const device = (id: string, driver: string): Device => ({ id, name: id, driver, settings: {} })
const REP = device('rep', 'reperix')
const FLU = device('flu', 'fluctus')
const ROCKETS = [[REP], [FLU], [REP, FLU], [REP, device('rep2', 'reperix')], [REP, FLU, device('f2', 'fluctus'), device('f3', 'fluctus')], []]

describe('starter pages', () => {
  it('have only panels that their device can fill', () => {
    for (const devices of ROCKETS) {
      for (const { device: id, kind, config } of starterPages('r', devices).flatMap(p => p.panels)) {
        const shown = id === undefined ? devices : devices.filter(d => d.id === id)
        if (id !== undefined) expect(shown).toHaveLength(1)
        for (const d of shown) expect(panelType(kind).supports(driverById(d.driver)!, config)).toBe(true)
      }
    }
  })

  it('have a panel for the altitude of each of several devices', () => {
    const [tracking] = starterPages('r', [REP, device('rep2', 'reperix')])
    expect(tracking.panels.filter(p => p.kind === 'altitude').map(p => p.device)).toEqual(['rep', 'rep2'])
  })

  it('pass their own checks unchanged, with nothing overlapping', () => {
    for (const devices of ROCKETS) {
      const pages = starterPages('r', devices)
      expect(sanitizePages(JSON.parse(JSON.stringify(pages)))).toEqual(pages)
    }
  })
})

describe('copyPages', () => {
  it("points the copy's panels at the copy's devices", () => {
    const pages = starterPages('r', [REP, FLU])
    const copy = copyPages(pages, 'r2', new Map([['rep', 'a'], ['flu', 'b']]))
    expect(copy.every((p, i) => p.rocket === 'r2' && p.id !== pages[i].id)).toBe(true)
    const devices = (list: typeof pages) => list.flatMap(p => p.panels.map(q => q.device))
    expect(devices(copy)).toEqual(devices(pages).map(d => ({ rep: 'a', flu: 'b' })[d!]))
  })
})

describe('cleanName', () => {
  it('trims, shortens and never leaves a page nameless', () => {
    expect(cleanName('  Ascent  ')).toBe('Ascent')
    expect(cleanName('x'.repeat(40))).toHaveLength(24)
    expect(cleanName('')).toBe('Untitled')
    expect(cleanName(7)).toBe('Untitled')
  })
})
