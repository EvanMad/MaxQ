import { constants, existsSync } from 'fs'
import { copyFile, mkdir, open, readdir, rename, rm, stat, type FileHandle } from 'fs/promises'
import { basename, join } from 'path'
import { PMTiles, TileType, type Header, type RangeResponse, type Source } from 'pmtiles'
import type { SavedMap } from '@shared/ipc'

/**
 * The maps saved for offline use: one folder of `.pmtiles` files, each an area
 * cut from the Protomaps basemap (OpenStreetMap data). The file is both the
 * storage and what the user copies to another laptop, so there is no index.
 */

export const MAP_EXTENSION = '.pmtiles'

/** Layers the map style draws. A file without them would import and then show nothing. */
const REQUIRED_LAYERS = ['earth', 'water', 'roads']

export class MapFileError extends Error {}

class FileSource implements Source {
  constructor(private readonly path: string, private readonly handle: FileHandle) {}

  getKey(): string {
    return this.path
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const bytes = new Uint8Array(length)
    const { bytesRead } = await this.handle.read(bytes, 0, length, offset)
    return { data: bytes.buffer.slice(0, bytesRead) }
  }
}

interface OpenMap {
  handle: FileHandle
  archive: PMTiles
  header: Header
  info: SavedMap
}

async function openMap(path: string): Promise<OpenMap> {
  const file = basename(path)
  const handle = await open(path, 'r').catch(() => {
    throw new MapFileError(`Couldn't open ${file}`)
  })
  try {
    const archive = new PMTiles(new FileSource(path, handle))
    const header = await archive.getHeader().catch(() => {
      throw new MapFileError(`${file} isn't a map file`)
    })
    const { size } = await handle.stat()
    if (size < header.tileDataOffset + (header.tileDataLength ?? 0)) throw new MapFileError(`${file} is incomplete`)

    const metadata = (await archive.getMetadata().catch(() => {
      throw new MapFileError(`${file} is damaged`)
    })) as { vector_layers?: { id?: unknown }[]; [key: string]: unknown }
    const layers = Array.isArray(metadata.vector_layers) ? metadata.vector_layers.map(l => l.id) : []
    if (header.tileType !== TileType.Mvt || !REQUIRED_LAYERS.every(id => layers.includes(id))) {
      throw new MapFileError(`${file} isn't a Protomaps basemap`)
    }

    // When the OpenStreetMap data was taken, as Protomaps' builds record it.
    const dataDate = metadata['planetiler:osm:osmosisreplicationtime']
    return {
      handle,
      archive,
      header,
      info: {
        file,
        sizeBytes: size,
        bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat],
        dataDate: typeof dataDate === 'string' ? dataDate : null,
        error: null,
      },
    }
  } catch (err) {
    await handle.close()
    throw err
  }
}

export class MapLibrary {
  /** Files in use, by name. Reading a tile needs the file's index, so they stay open. */
  private readonly opened = new Map<string, Promise<OpenMap>>()

  constructor(readonly dir: string) {}

  private async files(): Promise<string[]> {
    const names = await readdir(this.dir).catch(() => [] as string[])
    return names.filter(n => n.endsWith(MAP_EXTENSION) && !n.startsWith('.')).sort()
  }

  private open(file: string): Promise<OpenMap> {
    let map = this.opened.get(file)
    if (!map) {
      map = openMap(join(this.dir, file))
      this.opened.set(file, map)
      map.catch(() => this.opened.delete(file)) // so a file put right is read again
    }
    return map
  }

  async list(): Promise<SavedMap[]> {
    return Promise.all(
      (await this.files()).map(async file => {
        try {
          return (await this.open(file)).info
        } catch (err) {
          const sizeBytes = await stat(join(this.dir, file)).then(s => s.size, () => 0)
          return { file, sizeBytes, bounds: null, dataDate: null, error: (err as Error).message }
        }
      }),
    )
  }

  /** Checks a map file and copies it in, never over one already here. Returns its name in the library. */
  async import(path: string): Promise<string> {
    const { handle } = await openMap(path)
    await handle.close()

    await mkdir(this.dir, { recursive: true })
    const stem = basename(path, MAP_EXTENSION)
    let file = stem + MAP_EXTENSION
    for (let n = 2; existsSync(join(this.dir, file)); n++) file = `${stem} (${n})${MAP_EXTENSION}`

    // Copy then rename, so a crash or a full disk can't leave part of a map in the library.
    const tmp = join(this.dir, `.${file}.tmp`)
    try {
      await copyFile(path, tmp, constants.COPYFILE_FICLONE)
      await rename(tmp, join(this.dir, file))
    } catch (err) {
      await rm(tmp, { force: true })
      throw new MapFileError(`Couldn't save ${file}: ${(err as Error).message}`)
    }
    return file
  }

  async remove(file: string): Promise<void> {
    if (!(await this.files()).includes(file)) throw new MapFileError('Map not found')
    const map = await this.opened.get(file)?.catch(() => null)
    this.opened.delete(file)
    await map?.handle.close() // Windows won't delete an open file
    await rm(join(this.dir, file))
  }

  /** A vector tile from whichever saved map has it, or null. */
  async tile(z: number, x: number, y: number): Promise<ArrayBuffer | null> {
    for (const file of await this.files()) {
      try {
        const { archive, header } = await this.open(file)
        if (z < header.minZoom || z > header.maxZoom) continue
        const tile = await archive.getZxy(z, x, y)
        if (tile) return tile.data
      } catch {
        // Unreadable: Settings says why. Another map may still have the tile.
      }
    }
    return null
  }
}
