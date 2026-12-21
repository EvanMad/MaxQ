import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LAYOUT_FORMAT, LayoutStore, parseLayouts, readLayoutFile, serializeLayouts, writeLayoutFile } from './layoutFile'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'layouts-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const page = { id: 'p1', name: 'Tracking', icon: 'radio', panels: [{ id: 'a', kind: 'map', x: 0, y: 0, w: 6, h: 8, config: {} }] }

describe('parseLayouts', () => {
  it('reads back what serializeLayouts wrote', () => {
    expect(parseLayouts(serializeLayouts([page]), 'x.json')).toEqual([page])
  })

  it('names its format and version', () => {
    expect(JSON.parse(serializeLayouts([]))).toEqual({ format: LAYOUT_FORMAT, version: 1, pages: [] })
  })

  it('refuses files that are not layouts', () => {
    expect(() => parseLayouts('not json', 'a.json')).toThrow("a.json isn't a layout file")
    expect(() => parseLayouts('[]', 'a.json')).toThrow("isn't a layout file")
    expect(() => parseLayouts(JSON.stringify({ format: 'other', version: 1, pages: [] }), 'a.json')).toThrow("isn't a layout file")
  })

  it('refuses damaged and newer files', () => {
    const file = (o: object) => JSON.stringify({ format: LAYOUT_FORMAT, ...o })
    expect(() => parseLayouts(file({ version: 1, pages: {} }), 'a.json')).toThrow('a.json is damaged')
    expect(() => parseLayouts(file({ version: 0, pages: [] }), 'a.json')).toThrow('a.json is damaged')
    expect(() => parseLayouts(file({ version: 2, pages: [] }), 'a.json')).toThrow('a.json needs a newer version of the app')
  })
})

describe('layout files on disk', () => {
  it('write leaves no temporary file behind', () => {
    const path = join(dir, 'layouts.json')
    writeLayoutFile(path, [page])
    writeLayoutFile(path, [page, page])
    expect(readdirSync(dir)).toEqual(['layouts.json'])
    expect(readLayoutFile(path)).toHaveLength(2)
  })

  it('refuses a file too large to be a layout', () => {
    const path = join(dir, 'big.json')
    writeFileSync(path, Buffer.alloc(6 * 1024 * 1024, 32))
    expect(() => readLayoutFile(path)).toThrow("big.json isn't a layout file")
  })

  it('names a missing file', () => {
    expect(() => readLayoutFile(join(dir, 'gone.json'))).toThrow("Couldn't open gone.json")
  })
})

describe('LayoutStore', () => {
  it('has no pages before the first save, then keeps what it saved', () => {
    const store = new LayoutStore(join(dir, 'layouts.json'))
    expect(store.load()).toEqual({ pages: null })
    store.save([page])
    expect(new LayoutStore(join(dir, 'layouts.json')).load()).toEqual({ pages: [page] })
  })

  it('sets a damaged file aside instead of losing it', () => {
    const path = join(dir, 'layouts.json')
    writeFileSync(path, '{ broken')
    const loaded = new LayoutStore(path).load()
    expect(loaded.pages).toBeNull()
    expect(loaded.error).toMatch(/isn't a layout file; kept as layouts\.json\.damaged-\d+/)
    const aside = readdirSync(dir).find(f => f.startsWith('layouts.json.damaged-'))!
    expect(readFileSync(join(dir, aside), 'utf8')).toBe('{ broken')
  })

  it("leaves a newer app's file alone and won't save over it", () => {
    const path = join(dir, 'layouts.json')
    const newer = JSON.stringify({ format: LAYOUT_FORMAT, version: 9, pages: [] })
    writeFileSync(path, newer)
    const store = new LayoutStore(path)
    expect(store.load()).toEqual({ pages: null, error: 'layouts.json needs a newer version of the app' })
    expect(() => store.save([page])).toThrow(/Not saving over layouts.json/)
    expect(readFileSync(path, 'utf8')).toBe(newer)
  })

  it('refuses to save anything but a list of pages', () => {
    expect(() => new LayoutStore(join(dir, 'layouts.json')).save({})).toThrow('Invalid pages')
  })
})
