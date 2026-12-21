import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Compression, PMTiles, ResolvedValueCache, TileType, tileIdToZxy, type Entry, type Header, type Source } from 'pmtiles'
import type { MapDownload } from '@shared/ipc'
import { areaBounds } from '@shared/mapArea'
import { retry, tileIds } from './extract'
import { MapDownloads } from './MapDownloads'
import { MapLibrary } from './MapLibrary'
import { folderSize } from './storage'

retry.delayMs = 1

const ZOOM = 15
const CAPE_WRATH = { lat: 58.605, lng: -4.935, radiusKm: 20 }

/**
 * A stand-in for the world map: each tile holds its own name, except that every
 * third is the same "sea" tile, and tiles in the far north are missing. Only
 * lookups are faked; tile data is read by byte range, as from the real one.
 */
class World implements Source {
  requests = 0
  /** Runs before each read of tile data. */
  onRead = async () => {}
  readonly ids: number[]
  private readonly entries: Entry[] = []
  private readonly data: Buffer

  constructor(area: typeof CAPE_WRATH) {
    this.ids = tileIds(area, ZOOM).filter(id => tileIdToZxy(id)[2] > 0)
    const parts = [Buffer.from('sea')]
    let end = parts[0].length
    for (const id of this.ids) {
      if (id % 3 === 0) {
        this.entries.push({ tileId: id, offset: 0, length: parts[0].length, runLength: 1 })
        continue
      }
      const tile = Buffer.from(String(id))
      this.entries.push({ tileId: id, offset: end, length: tile.length, runLength: 1 })
      parts.push(tile)
      end += tile.length
    }
    this.data = Buffer.concat(parts)
  }

  getKey = () => 'world'

  async getBytes(offset: number, length: number, signal?: AbortSignal) {
    this.requests++
    await this.onRead()
    signal?.throwIfAborted()
    return { data: new Uint8Array(this.data.subarray(offset, offset + length)).buffer }
  }

  open = async (): Promise<PMTiles> => {
    const header = { maxZoom: ZOOM, tileDataOffset: 0, rootDirectoryOffset: 0, rootDirectoryLength: 1, tileCompression: Compression.None, tileType: TileType.Mvt } as Header
    const cache = Object.assign(new ResolvedValueCache(), { getHeader: async () => header, getDirectory: async () => this.entries })
    const archive = new PMTiles(this, cache)
    archive.getMetadata = async () => ({ vector_layers: ['earth', 'water', 'roads'].map(id => ({ id })) })
    return archive
  }
}

let dir: string
let library: MapLibrary
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'extract-test-'))
  library = new MapLibrary(dir)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function downloads(world: World) {
  const states: MapDownload[] = []
  return { states, service: new MapDownloads(library, s => states.push(s), world.open) }
}

describe('tileIds', () => {
  it('covers the area at every zoom, once each, in order', () => {
    const ids = tileIds(CAPE_WRATH, ZOOM)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...ids].sort((a, b) => a - b)).toEqual(ids)
    expect(new Set(ids.map(id => tileIdToZxy(id)[0])).size).toBe(ZOOM + 1)
  })
  it('works across the date line', () => {
    const columns = tileIds({ lat: 0, lng: 179.99, radiusKm: 5 }, 10).map(tileIdToZxy).filter(([z]) => z === 10).map(([, x]) => x)
    expect(new Set(columns)).toEqual(new Set([1023, 0]))
  })
})

describe('MapDownloads', () => {
  // 50 km has enough tiles to need more than one level of index.
  it.each([1, 20, 50])('saves every tile of a %i km area, exactly as in the world map', async radiusKm => {
    const area = { ...CAPE_WRATH, radiusKm }
    const world = new World(area)
    const { service, states } = downloads(world)
    const measured = await service.measure(area)
    await service.run('Cape Wrath', area)

    expect(states.at(-1)).toEqual({ status: 'done', file: 'Cape Wrath.pmtiles' })
    const [saved] = await library.list()
    expect(saved).toMatchObject({ error: null, area, maxZoom: ZOOM })
    areaBounds(area).forEach((deg, i) => expect(saved.bounds![i]).toBeCloseTo(deg, 6))
    expect(measured.ok && saved.sizeBytes - measured.bytes).toBeLessThan(200_000)

    const step = Math.max(1, Math.floor(world.ids.length / 1500)) // enough to reach every part of the file
    for (let i = 0; i < world.ids.length; i += step) {
      const id = world.ids[i]
      const tile = await library.tile(...tileIdToZxy(id))
      expect(tile && Buffer.from(tile).toString()).toBe(id % 3 === 0 ? 'sea' : String(id))
    }
    expect(world.requests).toBeLessThan(30) // neighbouring tiles are fetched together
  })

  it('leaves nothing behind when cancelled', async () => {
    const world = new World(CAPE_WRATH)
    const { service, states } = downloads(world)
    world.onRead = async () => service.cancel()
    await service.run('Cape Wrath', CAPE_WRATH)
    expect(states.at(-1)).toEqual({ status: 'idle' })
    expect(readdirSync(dir)).toEqual([])
  })

  it('carries on after a dropped connection', async () => {
    const world = new World(CAPE_WRATH)
    let drops = 1
    world.onRead = async () => {
      if (drops-- > 0) throw new TypeError('fetch failed')
    }
    const { service, states } = downloads(world)
    await service.run('Cape Wrath', CAPE_WRATH)
    expect(states.at(-1)).toMatchObject({ status: 'done' })
  })

  it('says why it failed, and keeps no part of the map', async () => {
    const world = new World(CAPE_WRATH)
    world.onRead = async () => {
      throw new TypeError('fetch failed')
    }
    const { service, states } = downloads(world)
    await service.run('Cape Wrath', CAPE_WRATH)
    expect(states.at(-1)).toEqual({ status: 'failed', name: 'Cape Wrath', error: "Couldn't reach the map server" })
    expect(readdirSync(dir)).toEqual([])
  })

  it('downloads one map at a time', async () => {
    const world = new World(CAPE_WRATH)
    const { service } = downloads(world)
    const first = service.run('One', CAPE_WRATH)
    expect(service.start('Two', CAPE_WRATH)).toEqual({ ok: false, error: 'A map is already downloading' })
    await first
  })
})

it('names from the user cannot leave the folder or hide the file', async () => {
  const world = new World({ ...CAPE_WRATH, radiusKm: 1 })
  const { service } = downloads(world)
  await service.run('../../.evil/name', { ...CAPE_WRATH, radiusKm: 1 })
  expect(readdirSync(dir)).toEqual(['evil name.pmtiles'])
})

it('cleanUp removes only unfinished maps', async () => {
  for (const name of ['.abc.pmtiles.tmp', 'mine.pmtiles', 'notes.txt']) writeFileSync(join(dir, name), 'x')
  await library.cleanUp()
  expect(readdirSync(dir).sort()).toEqual(['mine.pmtiles', 'notes.txt'])
  expect(await folderSize(dir)).toBe(2)
  expect(await folderSize(join(dir, 'missing'))).toBe(0)
})
