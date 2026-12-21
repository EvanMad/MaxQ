import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TileType, zxyToTileId } from 'pmtiles'
import { MapLibrary } from './MapLibrary'
import { OnlineMap } from './onlineMap'

function varint(n: number): number[] {
  const out: number[] = []
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128)
  return [...out, n]
}

/** A PMTiles v3 file holding one uncompressed tile. */
function pmtiles({ zxy = [1, 0, 0] as [number, number, number], tile = 'tile', type = TileType.Mvt, layers = ['earth', 'water', 'roads'] } = {}): Buffer {
  const directory = Buffer.from([1, zxyToTileId(...zxy), 1, tile.length, 1].flatMap(varint))
  const metadata = Buffer.from(
    JSON.stringify({ vector_layers: layers.map(id => ({ id })), 'planetiler:osm:osmosisreplicationtime': '2026-06-01T00:00:00Z' }),
  )
  const header = Buffer.alloc(127)
  header.write('PMTiles')
  header[7] = 3
  const metadataAt = 127 + directory.length
  const tilesAt = metadataAt + metadata.length
  const sections = [127, directory.length, metadataAt, metadata.length, 0, 0, tilesAt, tile.length, 1, 1, 1]
  sections.forEach((n, i) => header.writeBigUInt64LE(BigInt(n), 8 + i * 8))
  header.set([1, 1, 1, type, 0, 15], 96) // clustered, both uncompressed, tile type, zoom 0 to 15
  ;[-5.3, 58.42, -4.58, 58.8].forEach((deg, i) => header.writeInt32LE(Math.round(deg * 1e7), 102 + i * 4))
  return Buffer.concat([header, directory, metadata, Buffer.from(tile)])
}

const text = (data: ArrayBuffer | null) => data && Buffer.from(data).toString()

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'maps-test-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('MapLibrary', () => {
  let library: MapLibrary
  const source = (name: string, bytes: Buffer) => {
    const path = join(dir, name)
    writeFileSync(path, bytes)
    return path
  }
  beforeEach(() => {
    library = new MapLibrary(join(dir, 'maps'))
  })

  it('is empty before anything is imported', async () => {
    expect(await library.list()).toEqual([])
    expect(await library.tile(1, 0, 0)).toBeNull()
  })

  it('imports a map, lists it and serves its tiles', async () => {
    const bytes = pmtiles()
    expect(await library.import(source('Cape Wrath.pmtiles', bytes))).toBe('Cape Wrath.pmtiles')
    expect(await library.list()).toEqual([
      { file: 'Cape Wrath.pmtiles', sizeBytes: bytes.length, bounds: [-5.3, 58.42, -4.58, 58.8], dataDate: '2026-06-01T00:00:00Z', error: null },
    ])
    expect(text(await library.tile(1, 0, 0))).toBe('tile')
    expect(await library.tile(1, 1, 1)).toBeNull()
  })

  it('looks in every map for a tile', async () => {
    await library.import(source('a.pmtiles', pmtiles()))
    await library.import(source('b.pmtiles', pmtiles({ zxy: [1, 1, 1], tile: 'other' })))
    expect(text(await library.tile(1, 1, 1))).toBe('other')
  })

  it('never replaces a map of the same name', async () => {
    await library.import(source('a.pmtiles', pmtiles()))
    expect(await library.import(source('a.pmtiles', pmtiles({ tile: 'newer' })))).toBe('a (2).pmtiles')
    expect((await library.list()).map(m => m.file).sort()).toEqual(['a (2).pmtiles', 'a.pmtiles'])
  })

  it('refuses files it could not show, and keeps nothing of them', async () => {
    const whole = pmtiles()
    await expect(library.import(source('junk.pmtiles', Buffer.from('not a map at all')))).rejects.toThrow("junk.pmtiles isn't a map file")
    await expect(library.import(source('half.pmtiles', whole.subarray(0, -2)))).rejects.toThrow('half.pmtiles is incomplete')
    await expect(library.import(source('photo.pmtiles', pmtiles({ type: TileType.Png })))).rejects.toThrow("isn't a Protomaps basemap")
    await expect(library.import(source('other.pmtiles', pmtiles({ layers: ['trees'] })))).rejects.toThrow("isn't a Protomaps basemap")
    expect(await library.list()).toEqual([])
  })

  it('says what is wrong with a bad file in the folder, and still uses the others', async () => {
    await library.import(source('good.pmtiles', pmtiles()))
    writeFileSync(join(dir, 'maps', 'bad.pmtiles'), 'junk')
    expect((await library.list()).map(m => [m.file, m.error])).toEqual([
      ['bad.pmtiles', "bad.pmtiles isn't a map file"],
      ['good.pmtiles', null],
    ])
    expect(text(await library.tile(1, 0, 0))).toBe('tile')
  })

  it('deletes only maps of its own', async () => {
    await library.import(source('a.pmtiles', pmtiles()))
    await expect(library.remove('../a.pmtiles')).rejects.toThrow('Map not found')
    await library.remove('a.pmtiles')
    expect(await library.list()).toEqual([])
    expect(await library.tile(1, 0, 0)).toBeNull()
    expect(readdirSync(dir)).toContain('a.pmtiles') // the file it came from
  })
})

describe('OnlineMap', () => {
  const bytes = (s: string) => ({ data: new Uint8Array(Buffer.from(s)).buffer })

  it('keeps tiles it has fetched, for use offline', async () => {
    await new OnlineMap(dir, async () => ({ getZxy: async () => bytes('tile') })).tile(3, 1, 2)
    const offline = new OnlineMap(dir, () => Promise.reject(new Error('offline')))
    expect(text(await offline.tile(3, 1, 2))).toBe('tile')
    await expect(offline.tile(3, 1, 3)).rejects.toThrow('offline')
  })

  it('works again once back online', async () => {
    let online = false
    const map = new OnlineMap(dir, async () => {
      if (!online) throw new Error('offline')
      return { getZxy: async () => bytes('tile') }
    })
    await expect(map.tile(0, 0, 0)).rejects.toThrow('offline')
    online = true
    expect(text(await map.tile(0, 0, 0))).toBe('tile')
  })

  it('is null where the map is empty, and does not cache that', async () => {
    expect(await new OnlineMap(dir, async () => ({ getZxy: async () => undefined })).tile(0, 0, 0)).toBeNull()
    expect(readdirSync(dir)).toEqual([])
  })
})
