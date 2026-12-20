import { protocol } from 'electron'
import { dirname, join } from 'path'
import { mkdir, readFile, rename, writeFile } from 'fs/promises'

/**
 * Map tiles, served from a disk cache so the map works offline anywhere it
 * has been viewed before. Tiles not yet cached are fetched and stored.
 */

export const TILE_SCHEME = 'tiles'

const UPSTREAM = 'https://a.basemaps.cartocdn.com/light_all'
const TILE_PATH_RE = /^\/\d{1,2}\/\d+\/\d+\.png$/
const PNG_HEADERS = { 'Content-Type': 'image/png' }

type Tile = Buffer<ArrayBuffer>

/** Call before the app is ready. */
export function registerTileScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: TILE_SCHEME, privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: true } },
  ])
}

/** Call once the app is ready. */
export function handleTileRequests(cacheDir: string): void {
  // One upstream fetch per tile, however many requests ask for it at once.
  const inFlight = new Map<string, Promise<Tile | null>>()

  protocol.handle(TILE_SCHEME, async request => {
    const tilePath = new URL(request.url).pathname // e.g. /5/16/11.png
    if (!TILE_PATH_RE.test(tilePath)) return new Response(null, { status: 400 })

    const cacheFile = join(cacheDir, tilePath)
    const cached = await readFile(cacheFile).catch(() => null)
    if (cached) return new Response(cached, { headers: PNG_HEADERS })

    let pending = inFlight.get(tilePath)
    if (!pending) {
      pending = fetchAndCache(tilePath, cacheFile).finally(() => inFlight.delete(tilePath))
      inFlight.set(tilePath, pending)
    }
    const tile = await pending
    return tile ? new Response(tile, { headers: PNG_HEADERS }) : new Response(null, { status: 503 })
  })
}

async function fetchAndCache(tilePath: string, cacheFile: string): Promise<Tile | null> {
  let tile: Tile
  try {
    const res = await fetch(UPSTREAM + tilePath)
    if (!res.ok) return null
    tile = Buffer.from(await res.arrayBuffer())
  } catch {
    return null // offline
  }

  // Write then rename, so a crash can never leave a half-written tile in the cache.
  try {
    await mkdir(dirname(cacheFile), { recursive: true })
    const tmp = `${cacheFile}.${process.pid}.tmp`
    await writeFile(tmp, tile)
    await rename(tmp, cacheFile)
  } catch {
    // The tile is still good even if it could not be cached.
  }
  return tile
}
