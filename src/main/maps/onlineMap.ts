import { randomUUID } from 'crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { PMTiles } from 'pmtiles'
import { TIMEOUT_MS, worldMapUrl } from './worldMap'

/** The map for places that aren't saved: tiles are fetched as they are looked at. */

/** Opens the world map. Replaced in tests. */
export type OpenArchive = () => Promise<Pick<PMTiles, 'getZxy'>>

const openWorldMap: OpenArchive = async () => new PMTiles(await worldMapUrl())

export class OnlineMap {
  private archive: ReturnType<OpenArchive> | null = null

  /** Tiles already looked at are kept in `cacheDir`, so they work offline. */
  constructor(private readonly cacheDir: string, private readonly open: OpenArchive = openWorldMap) {}

  /** A vector tile; null where the map is empty. Throws when it isn't cached and can't be fetched. */
  async tile(z: number, x: number, y: number): Promise<ArrayBuffer | null> {
    const cacheFile = join(this.cacheDir, String(z), String(x), `${y}.mvt`)
    const cached = await readFile(cacheFile).catch(() => null)
    if (cached) return new Uint8Array(cached).buffer

    const archive = (this.archive ??= this.open())
    let data: ArrayBuffer | undefined
    try {
      data = (await (await archive).getZxy(z, x, y, AbortSignal.timeout(TIMEOUT_MS)))?.data
    } catch (err) {
      // PMTiles remembers a failed read for good, so start afresh once back online.
      if (this.archive === archive) this.archive = null
      throw err
    }
    if (!data) return null

    // Write then rename, so a crash can never leave a half-written tile in the cache.
    const tmp = `${cacheFile}.${randomUUID()}.tmp`
    try {
      await mkdir(dirname(cacheFile), { recursive: true })
      await writeFile(tmp, new Uint8Array(data))
      await rename(tmp, cacheFile)
    } catch {
      await rm(tmp, { force: true }).catch(() => {}) // the tile is still good even if it couldn't be cached
    }
    return data
  }
}
