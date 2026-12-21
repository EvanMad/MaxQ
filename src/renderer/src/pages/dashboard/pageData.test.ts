import { describe, expect, it, vi } from 'vitest'

// The map panel pulls in MapLibre, which needs a browser; these tests only need the panel specs.
vi.mock('@/components/TrackMap', () => ({ TrackMap: () => null }))

const { sanitizePages, sanitizePanels, starterPages, cleanName } = await import('./pageData')
const { overlaps } = await import('./layout')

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

  it("keeps the panel's device, but not one that isn't set up here when importing", () => {
    expect(sanitizePanels([panel({ device: 'f1' })])).toEqual([panel({ device: 'f1' })])
    expect(sanitizePanels([panel({ device: 7 })])[0]).not.toHaveProperty('device')
    const [a, b] = sanitizePanels([panel({ device: 'f1' }), panel({ device: 'f2', y: 9 })], { freshIds: true, devices: ['f1'] })
    expect([a.device, b.device]).toEqual(['f1', undefined])
    const other = panel({ device: 'f2', driver: 'fluctus' })
    expect(sanitizePanels([other], { freshIds: true, devices: ['f1'] })[0]).toMatchObject({ device: 'f2', driver: 'fluctus' })
    expect(sanitizePanels([panel({ device: 'f1', driver: '?' })])).toEqual([panel({ device: 'f1' })])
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

  it('gives imported pages new ids, so importing twice never clashes', () => {
    const file = [{ id: 'p', name: 'Recovery', icon: 'map', panels: [panel({})] }]
    const a = sanitizePages(file, { freshIds: true })!
    const b = sanitizePages(file, { freshIds: true })!
    expect(a[0].id).not.toBe(b[0].id)
    expect(a[0].id).not.toBe('p')
    expect(a[0].panels[0].id).not.toBe(b[0].panels[0].id)
  })
})

describe('starter pages', () => {
  it('are Tracking and Map, and take an earlier Tracking layout', () => {
    expect(starterPages().map(p => p.name)).toEqual(['Tracking', 'Map'])
    const old = sanitizePanels([panel({})])
    expect(starterPages(old)[0].panels).toBe(old)
  })

  it('pass their own checks unchanged', () => {
    const pages = starterPages()
    expect(sanitizePages(JSON.parse(JSON.stringify(pages)))).toEqual(pages)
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
