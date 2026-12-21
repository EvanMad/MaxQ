import { randomUUID } from 'crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import { PMTiles } from 'pmtiles'

/**
 * The online map: one Protomaps file covering the world, on any storage that
 * serves parts of a file. Only the tiles looked at are fetched.
 *
 * Set this to our own copy before release. While it is null, the newest build on
 * Protomaps' server is used, which is for development only: they ask apps not
 * to rely on it, and each build is deleted after about a week.
 * https://docs.protomaps.com/basemaps/downloads
 */
const WORLD_MAP_URL: string | null = null

const PROTOMAPS_BUILDS = 'https://build.protomaps.com'
const TIMEOUT_MS = 15_000
const DAY_MS = 86_400_000

async function newestBuild(): Promise<string> {
  for (let daysAgo = 0; daysAgo < 7; daysAgo++) {
    const date = new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10).replaceAll('-', '')
    const url = `${PROTOMAPS_BUILDS}/${date}.pmtiles`
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.ok) return url
  }
  throw new Error('No recent Protomaps build found')
}

/** Opens the world map. Replaced in tests. */
export type OpenArchive = () => Promise<Pick<PMTiles, 'getZxy'>>

const openWorldMap: OpenArchive = async () => new PMTiles(WORLD_MAP_URL ?? (await newestBuild()))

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
